import os

base_dir = r"c:\INTERNSHIPS\6. ULTRION TECH\TASK 6\APP\backend"

directories = [
    "app/api/v1/auth",
    "app/api/v1/documents",
    "app/api/v1/workflows",
    "app/api/v1/ai",
    "app/api/v1/audit",
    "app/api/v1/retention",
    "app/api/v1/analytics",
    "app/api/v1/search",
    "app/api/v1/admin",
    "app/core",
    "app/models",
    "app/schemas",
    "app/services",
    "app/repositories",
    "app/workers",
    "app/ai",
    "app/storage",
    "app/vector",
    "app/utils",
    "docker",
    "scripts",
    "tests",
]

for dir_path in directories:
    path = os.path.join(base_dir, dir_path.replace("/", os.sep))
    os.makedirs(path, exist_ok=True)
    if dir_path.startswith("app"):
        init_file = os.path.join(path, "__init__.py")
        if not os.path.exists(init_file):
            with open(init_file, "w") as f:
                pass

with open(os.path.join(base_dir, "app/__init__.py"), "w") as f:
    pass
with open(os.path.join(base_dir, "app/api/__init__.py"), "w") as f:
    pass
with open(os.path.join(base_dir, "app/api/v1/__init__.py"), "w") as f:
    pass

print("Scaffolding complete.")
