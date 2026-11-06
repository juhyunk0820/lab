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
    def make_archive(self, root, tags=None, revision=COMMIT, malicious=None, index=None):
        config = json.dumps({"os": "linux", "architecture": "amd64", "config": {"Labels": {"org.opencontainers.image.revision": revision}}}).encode()
        digest = hashlib.sha256(config).hexdigest()
        manifest = json.dumps([{"Config": digest + ".json", "RepoTags": tags or [TAG], "Layers": []}]).encode()
        path = root / "image.tar.gz"
        with tarfile.open(path, "w:gz") as archive:
            for name, content in [("manifest.json", manifest), (digest + ".json", config)]:
                member = tarfile.TarInfo(name)
                member.size = len(content)
                archive.addfile(member, io.BytesIO(content))
            if malicious:
                member = tarfile.TarInfo(malicious)
                member.type = tarfile.SYMTYPE
                member.linkname = "/outside"
                archive.addfile(member)
            if index is not None:
                content = json.dumps(index).encode()
                member = tarfile.TarInfo("index.json"); member.size = len(content)
                archive.addfile(member, io.BytesIO(content))
        return path, "sha256:" + digest

    def test_single_expected_image(self):
        with tempfile.TemporaryDirectory() as directory:
            path, image_id = self.make_archive(Path(directory))
            self.assertEqual(VALIDATOR.validate(path, COMMIT, image_id)["tag"], TAG)

    def test_extra_tag_is_rejected_before_load(self):
        with tempfile.TemporaryDirectory() as directory:
            path, image_id = self.make_archive(Path(directory), tags=[TAG, "lab-web:local"])
            with self.assertRaises(ValueError): VALIDATOR.validate(path, COMMIT, image_id)

    def test_bad_image_id(self):
        with tempfile.TemporaryDirectory() as directory:
            path, _ = self.make_archive(Path(directory))
            with self.assertRaises(ValueError): VALIDATOR.validate(path, COMMIT, "sha256:" + "0" * 64)

    def test_different_revision(self):
        with tempfile.TemporaryDirectory() as directory:
            path, image_id = self.make_archive(Path(directory), revision="b" * 40)
            with self.assertRaises(ValueError): VALIDATOR.validate(path, COMMIT, image_id)

    def test_traversal_and_links(self):
        for name in ["../outside", "/absolute", "link"]:
            with tempfile.TemporaryDirectory() as directory:
                path, image_id = self.make_archive(Path(directory), malicious=name)
                with self.assertRaises(ValueError): VALIDATOR.validate(path, COMMIT, image_id)

    def test_oci_extra_image(self):
        with tempfile.TemporaryDirectory() as directory:
            path, image_id = self.make_archive(Path(directory), index={"manifests": [{}, {}]})
            with self.assertRaises(ValueError): VALIDATOR.validate(path, COMMIT, image_id)

    def test_containerd_manifest_identity(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path, config_id = self.make_archive(root)
            with tarfile.open(path, "r:gz") as source:
                saved = [(member.name, source.extractfile(member).read()) for member in source.getmembers()]
            runtime = json.dumps({"config": {"digest": config_id}, "layers": []}).encode()
            digest = "sha256:" + hashlib.sha256(runtime).hexdigest()
            index = json.dumps({"manifests": [{"digest": digest, "annotations": {"io.containerd.image.name": TAG}}]}).encode()
            with tarfile.open(path, "w:gz") as archive:
                for name, content in saved + [("blobs/sha256/" + digest.split(":")[1], runtime), ("index.json", index)]:
                    member = tarfile.TarInfo(name); member.size = len(content)
                    archive.addfile(member, io.BytesIO(content))
            self.assertEqual(VALIDATOR.validate(path, COMMIT, digest)["imageId"], digest)


if __name__ == "__main__":
    unittest.main()
