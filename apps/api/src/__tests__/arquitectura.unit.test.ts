import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { describe, it, expect } from 'vitest';

// Reglas de capas (ver README, sección «Arquitectura»):
//  - dominio/ no depende de modules/ (ni de los .routes.ts de Fastify).
//  - shared/ es la capa más baja: no depende de modules/ ni de dominio/.
// Se analiza el texto de los imports relativos; no requiere compilar.

const SRC = resolve(process.cwd(), 'src');

function archivosTs(dir: string): string[] {
  const salida: string[] = [];
  for (const nombre of readdirSync(dir)) {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) {
      if (nombre === '__tests__') continue;
      salida.push(...archivosTs(ruta));
    } else if (nombre.endsWith('.ts') && !nombre.endsWith('.test.ts')) {
      salida.push(ruta);
    }
  }
  return salida;
}

const RE_IMPORT = /(?:from\s+|import\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g;

function importsDe(archivo: string): { spec: string; linea: number }[] {
  const lineas = readFileSync(archivo, 'utf8').split('\n');
  const salida: { spec: string; linea: number }[] = [];
  lineas.forEach((texto, i) => {
    for (const m of texto.matchAll(RE_IMPORT)) {
      salida.push({ spec: m[1], linea: i + 1 });
    }
  });
  return salida;
}

function infraccionesDe(capa: 'dominio' | 'shared', prohibidas: string[]): string[] {
  const raiz = join(SRC, capa);
  const faltas: string[] = [];
  for (const archivo of archivosTs(raiz)) {
    for (const { spec, linea } of importsDe(archivo)) {
      const destino = relative(SRC, resolve(archivo, '..', spec)).split(sep).join('/');
      if (prohibidas.some((p) => destino === p || destino.startsWith(p + '/'))) {
        faltas.push(`${relative(SRC, archivo).split(sep).join('/')}:${linea} -> ${destino}`);
      }
    }
  }
  return faltas;
}

describe('arquitectura por capas', () => {
  it('dominio/ no importa de modules/', () => {
    expect(infraccionesDe('dominio', ['modules'])).toEqual([]);
  });

  it('shared/ no importa de modules/ ni de dominio/', () => {
    expect(infraccionesDe('shared', ['modules', 'dominio'])).toEqual([]);
  });
});
