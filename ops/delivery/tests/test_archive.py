import gzip
import hashlib
import importlib.util
import io
import json
import tarfile
import tempfile
import unittest
from pathlib import Path

SPEC = importlib.util.spec_from_file_location("validator", Path(__file__).parents[1] / "verify-image-archive.py")
VALIDATOR = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(VALIDATOR)
COMMIT = "a" * 40
TAG = "lab-web:git-" + COMMIT


class ArchiveTests(unittest.TestCase):
    def make_archive(self, root, tags=None, revision=COMMIT, malicious=None,
                     oci=False, layers=None, stored_layers=None, compressed=False,
                     bad_layer_size=False, bad_config_descriptor=False, extra_index=False,
                     bad_root_size=False):
        layers = layers or []
        stored_layers = stored_layers if stored_layers is not None else layers
        config = json.dumps({
            "os": "linux", "architecture": "amd64",
            "config": {"Labels": {"org.opencontainers.image.revision": revision}},
            "rootfs": {"type": "layers", "diff_ids": ["sha256:" + hashlib.sha256(value).hexdigest() for value in layers]},
        }).encode()
        config_id = "sha256:" + hashlib.sha256(config).hexdigest()
        entries = {"blobs/sha256/" + config_id.split(":")[1]: config}
        layer_paths = []
        layer_descriptors = []
        for value in stored_layers:
            data = gzip.compress(value, mtime=0) if compressed else value
            digest = "sha256:" + hashlib.sha256(data).hexdigest()
            name = "blobs/sha256/" + digest.split(":")[1]
            entries[name] = data
            layer_paths.append(name)
            layer_descriptors.append({
                "digest": digest, "size": len(data),
                "mediaType": "application/vnd.oci.image.layer.v1.tar" + ("+gzip" if compressed else ""),
            })
        entries["manifest.json"] = json.dumps([{
            "Config": "blobs/sha256/" + config_id.split(":")[1],
            "RepoTags": tags or [TAG], "Layers": layer_paths,
        }]).encode()
        root_id = config_id
        if oci:
            config_descriptor = {"digest": config_id, "size": len(config), "mediaType": "application/vnd.oci.image.config.v1+json"}
            if bad_config_descriptor:
                config_descriptor["digest"] = "sha256:" + "0" * 64
            if bad_layer_size:
                layer_descriptors[0]["size"] += 1
            runtime = json.dumps({"schemaVersion": 2, "mediaType": VALIDATOR.OCI_MANIFEST,
                                  "config": config_descriptor, "layers": layer_descriptors}).encode()
            root_id = "sha256:" + hashlib.sha256(runtime).hexdigest()
            entries["blobs/sha256/" + root_id.split(":")[1]] = runtime
            descriptor = {"digest": root_id, "size": len(runtime), "mediaType": VALIDATOR.OCI_MANIFEST,
                          "annotations": {"io.containerd.image.name": TAG}}
            if bad_root_size:
                descriptor["size"] += 1
            descriptors = [descriptor, descriptor] if extra_index else [descriptor]
            entries["index.json"] = json.dumps({"schemaVersion": 2, "manifests": descriptors}).encode()
        path = root / "image.tar.gz"
        with tarfile.open(path, "w:gz") as archive:
            for name, content in entries.items():
                member = tarfile.TarInfo(name); member.size = len(content)
                archive.addfile(member, io.BytesIO(content))
            if malicious:
                member = tarfile.TarInfo(malicious); member.type = tarfile.SYMTYPE
                member.linkname = "/outside"; archive.addfile(member)
        return path, config_id, root_id

    def test_single_expected_image(self):
        with tempfile.TemporaryDirectory() as directory:
            path, config_id, _ = self.make_archive(Path(directory))
            self.assertEqual(VALIDATOR.validate(path, COMMIT, config_id)["tag"], TAG)

    def test_extra_tag_is_rejected_before_load(self):
        with tempfile.TemporaryDirectory() as directory:
            path, image_id, _ = self.make_archive(Path(directory), tags=[TAG, "lab-web:local"])
            with self.assertRaises(ValueError): VALIDATOR.validate(path, COMMIT, image_id)

    def test_bad_image_id(self):
        with tempfile.TemporaryDirectory() as directory:
            path, _, _ = self.make_archive(Path(directory))
            with self.assertRaises(ValueError): VALIDATOR.validate(path, COMMIT, "sha256:" + "0" * 64)

    def test_different_revision(self):
        with tempfile.TemporaryDirectory() as directory:
            path, image_id, _ = self.make_archive(Path(directory), revision="b" * 40)
            with self.assertRaises(ValueError): VALIDATOR.validate(path, COMMIT, image_id)

    def test_traversal_and_links(self):
        for name in ["../outside", "/absolute", "link"]:
            with tempfile.TemporaryDirectory() as directory:
                path, image_id, _ = self.make_archive(Path(directory), malicious=name)
                with self.assertRaises(ValueError): VALIDATOR.validate(path, COMMIT, image_id)

    def test_oci_extra_tagged_image(self):
        with tempfile.TemporaryDirectory() as directory:
            path, config_id, _ = self.make_archive(Path(directory), oci=True, extra_index=True)
            with self.assertRaises(ValueError): VALIDATOR.validate(path, COMMIT, config_id)

    def test_containerd_manifest_identity(self):
        with tempfile.TemporaryDirectory() as directory:
            path, config_id, root_id = self.make_archive(Path(directory), oci=True, layers=[b"layer-one", b"layer-two"])
            proof = VALIDATOR.validate(path, COMMIT, root_id)
            self.assertEqual(proof["imageId"], root_id)
            self.assertEqual(proof["configId"], config_id)
            self.assertEqual(len(proof["layerProofs"]), 2)

    def test_ci_config_id_and_local_oci_id_are_bound(self):
        with tempfile.TemporaryDirectory() as directory:
            path, config_id, root_id = self.make_archive(Path(directory), oci=True, layers=[b"payload"])
            proof = VALIDATOR.validate(path, COMMIT, config_id)
            self.assertNotEqual(config_id, root_id)
            self.assertEqual(proof["rootDescriptor"]["digest"], root_id)
            self.assertEqual(set(proof["acceptedImageIds"]), {config_id, root_id})

    def test_layer_bytes_order_is_verified(self):
        with tempfile.TemporaryDirectory() as directory:
            path, config_id, _ = self.make_archive(Path(directory), layers=[b"one", b"two"], stored_layers=[b"two", b"one"])
            with self.assertRaisesRegex(ValueError, "Ordered layer bytes"):
                VALIDATOR.validate(path, COMMIT, config_id)

    def test_oci_layer_size_is_verified(self):
        with tempfile.TemporaryDirectory() as directory:
            path, config_id, _ = self.make_archive(Path(directory), oci=True, layers=[b"payload"], bad_layer_size=True)
            with self.assertRaisesRegex(ValueError, "layer descriptor"):
                VALIDATOR.validate(path, COMMIT, config_id)

    def test_oci_config_reference_is_verified(self):
        with tempfile.TemporaryDirectory() as directory:
            path, config_id, _ = self.make_archive(Path(directory), oci=True, bad_config_descriptor=True)
            with self.assertRaisesRegex(ValueError, "config descriptor"):
                VALIDATOR.validate(path, COMMIT, config_id)

    def test_compressed_layer_diff_ids(self):
        with tempfile.TemporaryDirectory() as directory:
            path, config_id, _ = self.make_archive(Path(directory), oci=True, layers=[b"payload" * 100], compressed=True)
            proof = VALIDATOR.validate(path, COMMIT, config_id)
            self.assertEqual(proof["layerProofs"][0]["encoding"], "gzip")
            self.assertEqual(proof["diffIds"][0], "sha256:" + hashlib.sha256(b"payload" * 100).hexdigest())

    def test_descriptor_size_is_verified(self):
        with tempfile.TemporaryDirectory() as directory:
            path, config_id, _ = self.make_archive(Path(directory), oci=True, bad_root_size=True)
            with self.assertRaisesRegex(ValueError, "digest or size"):
                VALIDATOR.validate(path, COMMIT, config_id)


if __name__ == "__main__":
    unittest.main()
