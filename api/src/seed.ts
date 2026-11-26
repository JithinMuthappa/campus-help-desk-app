import "./config.js";
import bcrypt from "bcryptjs";
import { pool } from "./db.js";

async function seed(): Promise<void> {
  const studentPassword = await bcrypt.hash("student123", 10);
  const staffPassword = await bcrypt.hash("staff12345", 10);

  const student = await pool.query<{ id: string }>(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ('Jamie Student', 'student@campus.test', $1, 'student')
     ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
     RETURNING id`,
    [studentPassword],
  );
  await pool.query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ('Alex Staff', 'staff@campus.test', $1, 'staff')
     ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name`,
    [staffPassword],
  );
  await pool.query(
    `INSERT INTO tickets (student_id, title, description)
     SELECT $1, 'Wi-Fi connection in the library', 'I cannot connect to the campus Wi-Fi on the second floor.'
     WHERE NOT EXISTS (
       SELECT 1 FROM tickets WHERE student_id = $1 AND title = 'Wi-Fi connection in the library'
     )`,
    [student.rows[0].id],
  );
  console.log("Seed complete. Demo accounts: student@campus.test / student123; staff@campus.test / staff12345");
}

try {
  await seed();
} catch (error) {
  console.error("Database seed failed.", error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
