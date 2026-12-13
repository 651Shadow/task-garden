# Project 4: Task Garden

A daily task manager web app where every completed task grows a new plant in your virtual garden.

## Tech Stack & Requirements Covered
- **Front-End**:
  - Interface to add, edit, complete, filter, search, and delete tasks.
  - Vanilla JavaScript (`assets/js/app.js`) for DOM manipulation, virtual garden growth, and `localStorage` persistence.
  - **Flexbox** layout (`assets/css/style.css`) for the header, metrics strip, two-column workspace, forms, and task cards.
  - **Bootstrap 5.3** for the task form, buttons, toasts, and modals (Edit Task, Delete Confirmation, Plant Details).
  - **Tailwind CSS** utility classes for the virtual garden styling and smooth plant growth transitions.
- **Back-End**:
  - Database storage (`database/schema.sql` for MySQL, plus automatic SQLite fallback in `data/task_garden.sqlite` via `api/db.php`).
  - PHP RESTful CRUD endpoints (`api/tasks.php` supporting `GET`, `POST`, `PUT`/`PATCH`, `DELETE`).
  - AJAX (`fetch`) syncing between the front-end and the PHP/database backend.

## Running Locally

### Option 1: PHP Built-in Server (Fastest)
```powershell
C:\xampp\php\php.exe -S 127.0.0.1:8080
```
Open `http://127.0.0.1:8080` in your browser. If XAMPP MySQL is running, it automatically creates and uses the `task_garden` MySQL database; otherwise it seamlessly uses `data/task_garden.sqlite`.

### Option 2: XAMPP Apache + MySQL
1. Copy or symlink this folder into `C:\xampp\htdocs\task-garden`.
2. Start **Apache** and **MySQL** in XAMPP Control Panel.
3. (Optional) Import `database/schema.sql` in phpMyAdmin — or let `api/db.php` auto-create the database and `tasks` table on first load.
4. Visit `http://localhost/task-garden`.
