import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcrypt'

const prisma = new PrismaClient()

const admin = await prisma.usuario.findUnique({
  where: { username: 'admin' },
  select: { id: true, username: true, activo: true, passwordHash: true, roleId: true, role: { select: { slug: true, nombre: true } } }
})

if (!admin) {
  console.log('❌ NO EXISTE usuario admin en la BD')
} else {
  console.log('✅ Usuario encontrado')
  console.log('  activo:', admin.activo)
  console.log('  role:', JSON.stringify(admin.role))
  console.log('  hash prefix:', admin.passwordHash?.substring(0, 10))
  const valid = await bcrypt.compare('admin', admin.passwordHash ?? '')
  console.log('  password "admin" válida:', valid)
  const valid2 = await bcrypt.compare('Admin123', admin.passwordHash ?? '')
  console.log('  password "Admin123" válida:', valid2)
}

await prisma.$disconnect()
