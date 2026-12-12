#!/usr/bin/env node
/**
 * Genera src/data/ubigeo.json a partir del dataset
 * "Perú: Equivalencia de códigos de UBIGEO de RENIEC e INEI" (jmcastagnetto).
 *
 * Fuente: https://github.com/jmcastagnetto/ubigeo-peru-aumentado
 *   - Datos: códigos UBIGEO oficiales del INEI (con equivalencia RENIEC)
 *   - Licencia: MIT (https://github.com/jmcastagnetto/ubigeo-peru-aumentado/blob/main/LICENSE)
 *
 * Uso: node scripts/build-ubigeo.js
 */
const { writeFileSync } = require('fs');
const { join } = require('path');
const https = require('https');

const BASE = 'https://raw.githubusercontent.com/jmcastagnetto/ubigeo-peru-aumentado/main';
const FILES = {
  departamentos: 'ubigeo_departamento.json',
  provincias: 'ubigeo_provincia.json',
  distritos: 'ubigeo_distrito.json',
};

const LOWER_WORDS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'en', 'el', 'a']);

function titleCase(name) {
  return name
    .toLowerCase()
    .split(' ')
    .map((word, i) => {
      if (i > 0 && LOWER_WORDS.has(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode} for ${url}`));
        res.resume();
        return;
      }
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject);
  });
}

async function main() {
  const [deps, provs, dists] = await Promise.all([
    getJson(`${BASE}/${FILES.departamentos}`),
    getJson(`${BASE}/${FILES.provincias}`),
    getJson(`${BASE}/${FILES.distritos}`),
  ]);

  const departamentos = deps.map((d) => ({
    code: d.inei.slice(0, 2),
    name: titleCase(d.departamento.trim()),
  }));

  const provincias = provs.map((p) => ({
    code: p.inei.slice(0, 4),
    name: titleCase(p.provincia.trim()),
    departamento: p.inei.slice(0, 2),
  }));

  const distritos = dists
    .filter((d) => {
      if (!d.inei) {
        console.log(`sin codigo INEI (omitido): ${d.departamento}/${d.provincia}/${d.distrito}`);
        return false;
      }
      return true;
    })
    .map((d) => ({
      code: d.inei,
      name: titleCase(d.distrito.trim()),
      provincia: d.inei.slice(0, 4),
      departamento: d.inei.slice(0, 2),
    }));

  const out = { departamentos, provincias, distritos };
  const file = join(__dirname, '..', 'src', 'data', 'ubigeo.json');
  writeFileSync(file, JSON.stringify(out));

  console.log(`departamentos: ${departamentos.length}`);
  console.log(`provincias: ${provincias.length}`);
  console.log(`distritos: ${distritos.length}`);
  console.log(`escrito: ${file}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
