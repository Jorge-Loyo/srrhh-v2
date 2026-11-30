import pg from 'pg'
const { Client } = pg

const c = new Client({ connectionString: process.env.DATABASE_URL })
await c.connect()

const r1 = await c.query(`
  SELECT literal_puesto, especialidad, codigo_registro, codigo_cargo, motivo_origen
  FROM dim_concurso
  LIMIT 20
`)
console.log('=== dim_concurso sample ===')
r1.rows.forEach(r => console.log(JSON.stringify(r)))

const r2 = await c.query(`
  SELECT dcon.codigo_cargo,
         dcon.literal_puesto AS lp_concurso,
         dc.literal_puesto AS lp_cargos,
         dp.literal_puesto AS lp_puestos,
         dp.especialidad
  FROM dim_concurso dcon
  JOIN dim_cargos dc ON dc.codigo_cargo = dcon.codigo_cargo
  LEFT JOIN dim_puestos dp ON dp.id_sial_rol = dc.cargo_id_sistema
  LIMIT 15
`)
console.log('\n=== join dim_cargos + dim_puestos ===')
r2.rows.forEach(r => console.log(JSON.stringify(r)))

const r3 = await c.query(`
  SELECT motivo_origen, count(*) FROM dim_concurso GROUP BY motivo_origen
`)
console.log('\n=== motivo_origen valores ===')
r3.rows.forEach(r => console.log(JSON.stringify(r)))

await c.end()
