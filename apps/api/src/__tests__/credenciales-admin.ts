/**
 * Credenciales del admin para los tests de integración (*.http.test.ts).
 * Se leen del entorno: nunca se hardcodean en el repo.
 */
export function credencialesAdminTest(): { username: string; password: string } {
  const password = process.env.TEST_ADMIN_PASS
  if (!password) {
    throw new Error('Definí TEST_ADMIN_PASS (y opcionalmente TEST_ADMIN_USER) para correr los tests HTTP')
  }
  return { username: process.env.TEST_ADMIN_USER ?? 'admin', password }
}
