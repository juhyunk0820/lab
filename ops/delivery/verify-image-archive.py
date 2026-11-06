"""Verify archive bytes and the config/OCI identity used by a local Docker engine."""
import argparse
import gzip
import hashlib
import json
import posixpath
import re
import tarfile
from pathlib import Path

SHA256 = re.compile(r"sha256:[a-f0-9]{64}")
OCI_MANIFEST = "application/vnd.oci.image.manifest.v1+json"
DOCKER_MANIFEST = "application/vnd.docker.distribution.manifest.v2+json"
OCI_INDEX = "application/vnd.oci.image.index.v1+json"
DOCKER_INDEX = "application/vnd.docker.distribution.manifest.list.v2+json"
CONFIG_TYPES = {"application/vnd.oci.image.config.v1+json", "application/vnd.docker.container.image.v1+json"}
PLAIN_LAYERS = {"application/vnd.oci.image.layer.v1.tar", "application/vnd.docker.image.rootfs.diff.tar"}
GZIP_LAYERS = {"application/vnd.oci.image.layer.v1.tar+gzip", "application/vnd.docker.image.rootfs.diff.tar.gzip"}
LIMIT = 8 * 1024**3


def validate(path: Path, commit: str, image_id: str) -> dict:
    expected_tag = f"lab-web:git-{commit}"
    with tarfile.open(path, "r:*") as archive:
        members = archive.getmembers()
        if len(members) > 10000 or sum(item.size for item in members) > LIMIT:
            raise ValueError("Archive exceeds validation limits")
        names = set()
        for item in members:
            name = item.name
            if (name in names or name.startswith(("/", "\\")) or "\\" in name
                    or posixpath.normpath(name).startswith("..")
                    or not (item.isfile() or item.isdir())):
                raise ValueError("Unsafe or duplicate archive entry")
            names.add(name)

        def read_json(name, limit=1024 * 1024):
            item = archive.getmember(name)
            if not item.isfile() or item.size > limit:
                raise ValueError("Invalid archive JSON member")
            with archive.extractfile(item) as stream:
                raw = stream.read(limit + 1)
            if len(raw) > limit:
                raise ValueError("Archive JSON exceeds limit")
            return json.loads(raw), raw

        def descriptor_json(descriptor):
            digest = descriptor.get("digest", "")
            if not SHA256.fullmatch(digest):
                raise ValueError("Invalid OCI descriptor digest")
            document, data = read_json("blobs/sha256/" + digest.split(":", 1)[1])
            if len(data) != descriptor.get("size") or "sha256:" + hashlib.sha256(data).hexdigest() != digest:
                raise ValueError("OCI descriptor byte digest or size mismatch")
            return document, data

        layer_cache = {}
        expanded_total = 0

        def hash_stream(stream):
            digest = hashlib.sha256()
            count = 0
            while chunk := stream.read(1024 * 1024):
                count += len(chunk)
                if count > LIMIT:
                    raise ValueError("Expanded layer exceeds limit")
                digest.update(chunk)
            return "sha256:" + digest.hexdigest(), count

        def layer_proof(name):
            nonlocal expanded_total
            if name in layer_cache:
                return layer_cache[name]
            item = archive.getmember(name)
            if not item.isfile():
                raise ValueError("Missing image layer")
            with archive.extractfile(item) as stream:
                prefix = stream.read(4)
                stream.seek(0)
                stored_digest, stored_size = hash_stream(stream)
            if prefix[:2] == b"\x1f\x8b":
                with archive.extractfile(item) as stream, gzip.GzipFile(fileobj=stream) as decoded:
                    diff_id, expanded_size = hash_stream(decoded)
                encoding = "gzip"
            elif prefix == b"\x28\xb5\x2f\xfd":
                raise ValueError("Zstd layer verification is not supported")
            else:
                diff_id, expanded_size, encoding = stored_digest, stored_size, "plain"
            expanded_total += expanded_size
            if expanded_total > LIMIT:
                raise ValueError("Expanded image exceeds limit")
            result = {"digest": stored_digest, "size": stored_size, "diffId": diff_id, "encoding": encoding}
            layer_cache[name] = result
            return result

        manifest, _ = read_json("manifest.json")
        if not isinstance(manifest, list) or len(manifest) != 1 or not isinstance(manifest[0], dict):
            raise ValueError("Exactly one image is required")
        image = manifest[0]
        if image.get("RepoTags") != [expected_tag]:
            raise ValueError("Archive must contain only the expected immutable commit tag")
        config, raw_config = read_json(image["Config"])
        config_id = "sha256:" + hashlib.sha256(raw_config).hexdigest()
        if config.get("os") != "linux" or config.get("architecture") != "amd64":
            raise ValueError("Expected linux/amd64 image")
        revision = ((config.get("config") or {}).get("Labels") or {}).get("org.opencontainers.image.revision")
        if revision is not None and revision != commit:
            raise ValueError("Image revision label does not match commit")
        rootfs = config.get("rootfs", {})
        diff_ids = rootfs.get("diff_ids")
        if rootfs.get("type") != "layers" or not isinstance(diff_ids, list) or any(not SHA256.fullmatch(value) for value in diff_ids):
            raise ValueError("Invalid config rootfs diff IDs")
        if not isinstance(image.get("Layers"), list) or len(image["Layers"]) != len(diff_ids):
            raise ValueError("Config and archive layer counts differ")
        layer_proofs = []
        for name, diff_id in zip(image["Layers"], diff_ids):
            proof = layer_proof(name)
            if proof["diffId"] != diff_id:
                raise ValueError("Ordered layer bytes differ from config rootfs")
            layer_proofs.append(proof)

        accepted_ids = {config_id}
        root_descriptor = None
        if "index.json" in names:
            index, _ = read_json("index.json")
            descriptors = index.get("manifests", [])
            if len(descriptors) != 1:
                raise ValueError("OCI index must refer to one tagged image")
            descriptor = descriptors[0]
            for key in ("io.containerd.image.name", "org.opencontainers.image.ref.name"):
                value = descriptor.get("annotations", {}).get(key)
                if value is not None and value not in (expected_tag, f"docker.io/library/{expected_tag}", f"git-{commit}"):
                    raise ValueError("Unexpected OCI image tag")
            visited = set()

            def verify_runtime_descriptor(current, depth=0):
                digest = current.get("digest", "")
                if depth > 4 or len(visited) > 64:
                    raise ValueError("Invalid OCI descriptor graph")
                if digest in visited:
                    return False
                visited.add(digest)
                document, _ = descriptor_json(current)
                media_type = current.get("mediaType")
                if media_type in (OCI_MANIFEST, DOCKER_MANIFEST):
                    if current.get("annotations", {}).get("vnd.docker.reference.type") == "attestation-manifest":
                        return False
                    config_descriptor = document.get("config", {})
                    if (config_descriptor.get("digest") != config_id
                            or config_descriptor.get("size") != len(raw_config)
                            or config_descriptor.get("mediaType") not in CONFIG_TYPES):
                        raise ValueError("OCI config descriptor differs from verified config bytes")
                    _, oci_config = descriptor_json(config_descriptor)
                    if oci_config != raw_config:
                        raise ValueError("OCI runtime config bytes differ")
                    layers = document.get("layers")
                    if not isinstance(layers, list) or len(layers) != len(diff_ids):
                        raise ValueError("OCI runtime layer count differs")
                    for layer, expected_diff_id in zip(layers, diff_ids):
                        digest = layer.get("digest", "")
                        if not SHA256.fullmatch(digest):
                            raise ValueError("Invalid OCI layer digest")
                        proof = layer_proof("blobs/sha256/" + digest.split(":", 1)[1])
                        layer_type = layer.get("mediaType")
                        if (proof["digest"] != digest or proof["size"] != layer.get("size")
                                or proof["diffId"] != expected_diff_id
                                or (layer_type in PLAIN_LAYERS and proof["encoding"] != "plain")
                                or (layer_type in GZIP_LAYERS and proof["encoding"] != "gzip")
                                or layer_type not in PLAIN_LAYERS | GZIP_LAYERS):
                            raise ValueError("OCI layer descriptor does not match verified ordered layer bytes")
                    return True
                if media_type not in (OCI_INDEX, DOCKER_INDEX):
                    raise ValueError("Unsupported OCI root media type")
                found = False
                for child in document.get("manifests", []):
                    found = verify_runtime_descriptor(child, depth + 1) or found
                return found

            if not verify_runtime_descriptor(descriptor):
                raise ValueError("OCI tag does not reach the expected runtime config")
            root_descriptor = {key: descriptor[key] for key in ("digest", "size", "mediaType")}
            accepted_ids.add(root_descriptor["digest"])
        if image_id not in accepted_ids:
            raise ValueError("Archive image identity digest mismatch")
        return {
            "schemaVersion": 1, "tag": expected_tag, "imageId": image_id,
            "configId": config_id, "configSize": len(raw_config),
            "os": "linux", "architecture": "amd64", "diffIds": diff_ids,
            "layerProofs": layer_proofs, "acceptedImageIds": sorted(accepted_ids),
            "rootDescriptor": root_descriptor,
        }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path)
    parser.add_argument("commit")
    parser.add_argument("image_id")
    args = parser.parse_args()
    try:
        print(json.dumps(validate(args.archive, args.commit, args.image_id)))
    except ValueError as error:
        raise SystemExit(f"Image archive validation failed: {error}")
    except (KeyError, TypeError, OSError, tarfile.TarError, AttributeError):
        raise SystemExit("Image archive validation failed (details suppressed)")
