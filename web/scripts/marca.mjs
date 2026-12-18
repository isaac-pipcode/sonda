// Publica o pacote de identidade visual (marca/) no site: copia os arquivos para
// web/public/marca/, gera o zip para download e põe favicon e card social na raiz.
// Roda antes do build e do dev (scripts prebuild/predev); web/public/ não é versionado.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, copyFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const web = fileURLToPath(new URL("..", import.meta.url));
const marca = join(web, "..", "marca");
const publico = join(web, "public");
const destino = join(publico, "marca");
const ZIP = "sonda-identidade-visual.zip";

rmSync(destino, { recursive: true, force: true });
mkdirSync(destino, { recursive: true });
for (const d of ["svg", "png", "tokens", "fontes", "aplicacoes"]) cpSync(join(marca, d), join(destino, d), { recursive: true });
copyFileSync(join(marca, "README.md"), join(destino, "README.md"));
copyFileSync(join(marca, "svg", "favicon.svg"), join(publico, "favicon.svg"));
copyFileSync(join(marca, "png", "favicon-32.png"), join(publico, "favicon-32.png"));
copyFileSync(join(marca, "png", "favicon-180.png"), join(publico, "apple-touch-icon.png"));
copyFileSync(join(marca, "aplicacoes", "card-social.png"), join(publico, "card-social.png"));

// zip sem compressão (PNG e woff2 já são comprimidos): o formato é simples o bastante
// para não depender de pacote externo.
const TAB = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = TAB[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const arquivos = [];
const varrer = (d) => { for (const n of readdirSync(d).sort()) { const p = join(d, n); statSync(p).isDirectory() ? varrer(p) : arquivos.push(p); } };
for (const d of ["README.md", "svg", "png", "tokens", "fontes", "aplicacoes", "fonte"]) {
  const p = join(marca, d);
  statSync(p).isDirectory() ? varrer(p) : arquivos.push(p);
}
const partes = [], central = [];
let pos = 0;
for (const p of arquivos) {
  const nome = Buffer.from("sonda-identidade-visual/" + relative(marca, p).split(sep).join("/"), "utf8");
  const dados = readFileSync(p), crc = crc32(dados);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
  local.writeUInt32LE(crc, 14); local.writeUInt32LE(dados.length, 18); local.writeUInt32LE(dados.length, 22); local.writeUInt16LE(nome.length, 26);
  const cab = Buffer.alloc(46);
  cab.writeUInt32LE(0x02014b50, 0); cab.writeUInt16LE(20, 4); cab.writeUInt16LE(20, 6); cab.writeUInt16LE(0x0800, 8);
  cab.writeUInt32LE(crc, 16); cab.writeUInt32LE(dados.length, 20); cab.writeUInt32LE(dados.length, 24); cab.writeUInt16LE(nome.length, 28); cab.writeUInt32LE(pos, 42);
  partes.push(local, nome, dados); central.push(cab, nome);
  pos += 30 + nome.length + dados.length;
}
const tamCentral = central.reduce((s, b) => s + b.length, 0);
const fim = Buffer.alloc(22);
fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(arquivos.length, 8); fim.writeUInt16LE(arquivos.length, 10);
fim.writeUInt32LE(tamCentral, 12); fim.writeUInt32LE(pos, 16);
writeFileSync(join(destino, ZIP), Buffer.concat([...partes, ...central, fim]));
console.log(`[marca] ${arquivos.length} arquivos em public/marca/${ZIP}`);
