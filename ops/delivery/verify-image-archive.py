"""Validate a single docker-save archive without extracting or executing it."""
import argparse
import hashlib
import json
import posixpath
import re
import tarfile
from pathlib import Path


def validate(path: Path, commit: str, image_id: str) -> dict:
    expected_tag = f"lab-web:git-{commit}"
    with tarfile.open(path, "r:gz") as archive:
        members = archive.getmembers()
        if len(members) > 10000 or sum(item.size for item in members) > 8 * 1024**3:
            raise ValueError("Archive exceeds validation limits")
        names = set()
        for item in members:
            name = item.name
            if (name in names or name.startswith(("/", "\\")) or "\\" in name
                    or posixpath.normpath(name).startswith("..")
                    or not (item.isfile() or item.isdir())):
                raise ValueError("Unsafe or duplicate archive entry")
            names.add(name)

        def read_json(name: str, limit: int = 1024 * 1024):
            item = archive.getmember(name)
            if not item.isfile() or item.size > limit:
                raise ValueError("Invalid archive JSON member")
            with archive.extractfile(item) as stream:
                raw = stream.read(limit + 1)
            if len(raw) > limit:
                raise ValueError("Archive JSON exceeds limit")
            return json.loads(raw), raw

        manifest, _ = read_json("manifest.json")
        if not isinstance(manifest, list) or len(manifest) != 1:
            raise ValueError("Exactly one image is required")
        image = manifest[0]
        if image.get("RepoTags") != [expected_tag]:
            raise ValueError("Archive must contain only the expected immutable commit tag")
        config, raw = read_json(image["Config"])
        config_id = "sha256:" + hashlib.sha256(raw).hexdigest()
        # Classic Docker exposes the config digest as .Id. Containerd-backed
        # Docker can expose the tagged OCI manifest/index digest instead.
        acceptable_ids = {config_id}
        if config.get("os") != "linux" or config.get("architecture") != "amd64":
            raise ValueError("Expected linux/amd64 image")
        revision = ((config.get("config") or {}).get("Labels") or {}).get("org.opencontainers.image.revision")
        if revision is not None and revision != commit:
            raise ValueError("Image revision label does not match commit")
        if "index.json" in names:
            index, _ = read_json("index.json")
            descriptors = index.get("manifests", [])
            if len(descriptors) != 1:
                raise ValueError("OCI index must refer to one image")
            annotations = descriptors[0].get("annotations", {})
            for key in ("io.containerd.image.name", "org.opencontainers.image.ref.name"):
                value = annotations.get(key)
                if value is not None and value not in (expected_tag, f"docker.io/library/{expected_tag}", f"git-{commit}"):
                    raise ValueError("Unexpected OCI image tag")
            visited = set()

            def references_expected_config(descriptor, depth=0):
                digest = descriptor.get("digest", "")
                if depth > 4 or len(visited) > 64 or not re.fullmatch(r"sha256:[a-f0-9]{64}", digest):
                    raise ValueError("Invalid OCI descriptor graph")
                if digest in visited:
                    return False
                visited.add(digest)
                document, data = read_json("blobs/sha256/" + digest.split(":", 1)[1])
                if "sha256:" + hashlib.sha256(data).hexdigest() != digest:
                    raise ValueError("OCI descriptor blob digest mismatch")
                if "config" in document:
                    if descriptor.get("annotations", {}).get("vnd.docker.reference.type") == "attestation-manifest":
                        return False
                    if document["config"].get("digest") != config_id:
                        raise ValueError("OCI runtime config differs from docker-save manifest")
                    return True
                found = False
                for child in document.get("manifests", []):
                    found = references_expected_config(child, depth + 1) or found
                return found

            if not references_expected_config(descriptors[0]):
                raise ValueError("OCI tag does not reach the expected runtime config")
            acceptable_ids.add(descriptors[0]["digest"])
        if image_id not in acceptable_ids:
            raise ValueError("Archive image identity digest mismatch")
        for layer in image.get("Layers", []):
            if layer not in names or not archive.getmember(layer).isfile():
                raise ValueError("Missing image layer")
        return {"tag": expected_tag, "imageId": image_id}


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
