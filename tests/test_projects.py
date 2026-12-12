import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from pydantic import ValidationError

from backend import project_service as service
from backend.project_models import ProjectCreate, ProjectUpdate


class ProjectStorageTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        database = Path(directory.name) / "projects.sqlite3"
        replacement = patch.object(service, "DATABASE_PATH", database)
        replacement.start()
        self.addCleanup(replacement.stop)

    def create(self, name="Example"):
        return service.create_project(ProjectCreate(
            name=name,
            language="python",
            code="  # indentation preserved\nprint(input())\n",
            stdin="hello\n",
        ))

    def test_create_and_load_preserve_contents(self):
        created = self.create("  Example  ")
        loaded = service.get_project(created.id)
        self.assertEqual(loaded, created)
        self.assertEqual(loaded.name, "Example")
        self.assertTrue(loaded.code.startswith("  #"))
        self.assertEqual(loaded.stdin, "hello\n")
        self.assertEqual(loaded.version, 1)
        self.assertIsNotNone(loaded.created_at.tzinfo)

    def test_stale_update_preserves_newer_saved_code(self):
        original = self.create()
        current = service.update_project(original.id, ProjectUpdate(
            name=original.name, language="python", code="print(2)",
            stdin="", expected_version=1,
        ))
        self.assertEqual(current.version, 2)
        self.assertEqual(current.created_at, original.created_at)
        with self.assertRaises(service.ProjectConflictError):
            service.update_project(original.id, ProjectUpdate(
                name=original.name, language="python", code="print(999)",
                stdin="", expected_version=1,
            ))
        loaded = service.get_project(original.id)
        self.assertEqual(loaded.code, "print(2)")
        self.assertEqual(loaded.version, 2)

    def test_same_name_creates_distinct_projects(self):
        first = self.create()
        second = self.create()
        self.assertNotEqual(first.id, second.id)
        self.assertEqual(len(service.list_projects()), 2)

    def test_project_names_are_data_not_sql(self):
        project = self.create("Example'); DROP TABLE projects; --")
        self.assertEqual(service.get_project(project.id).name, project.name)
        self.create("Still works")
        self.assertEqual(len(service.list_projects()), 2)

    def test_missing_projects_are_not_created_by_updates(self):
        self.assertIsNone(service.get_project("missing"))
        result = service.update_project("missing", ProjectUpdate(
            name="Missing", language="python", code="print(1)",
            stdin="", expected_version=1,
        ))
        self.assertIsNone(result)
        self.assertEqual(service.list_projects(), [])

    def test_invalid_names_and_versions_are_rejected(self):
        with self.assertRaises(ValidationError):
            self.create("   ")
        with self.assertRaises(ValidationError):
            ProjectUpdate(name="Example", language="python", code="",
                          expected_version=0)


if __name__ == "__main__":
    unittest.main()
