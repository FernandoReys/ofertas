// Arte da oferta (1080×1080): foto do produto + % OFF + De/Por + selo "Ofertas do dia".
// O bot fotografa este HTML com o navegador do WhatsApp Web e manda a imagem no grupo;
// o painel mostra o mesmo HTML como prévia.
import { brl } from './formatar.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// foto: endereço que o navegador consegue abrir (URL da Shopee ou data URL).
// marca: texto do selo (ajustes do painel).
export function htmlArte(o, foto = o.imagem, marca = 'Ofertas do dia') {
  const desconto = o.precoOriginal && o.preco < o.precoOriginal ? Math.round((1 - o.preco / o.precoOriginal) * 100) : 0;
  const nome = String(o.nome ?? '').trim();
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; }
  html, body { width: 1080px; height: 1080px; overflow: hidden; }
  body { font-family: 'Segoe UI', Roboto, Arial, sans-serif; background: #fff; position: relative; }
  .foto { position: absolute; left: 0; right: 0; top: 0; height: 700px; display: flex; align-items: center; justify-content: center; padding: 40px 60px 20px; }
  .foto img { max-width: 100%; max-height: 100%; object-fit: contain; }
  .selo { position: absolute; top: 34px; right: 34px; background: #111; color: #fff; border-radius: 999px; padding: 14px 26px;
    font-size: 30px; font-weight: 800; letter-spacing: 1px; display: flex; align-items: center; gap: 12px; }
  .selo i { width: 18px; height: 18px; border-radius: 50%; background: #ff5a36; display: inline-block; }
  .off { position: absolute; top: 30px; left: 30px; width: 190px; height: 190px; border-radius: 50%;
    background: linear-gradient(135deg, #ff7a2f, #e8334a); color: #fff; display: flex; flex-direction: column;
    align-items: center; justify-content: center; box-shadow: 0 12px 30px rgba(232, 51, 74, .35); transform: rotate(-8deg); }
  .off b { font-size: 66px; line-height: 1; font-weight: 900; }
  .off span { font-size: 30px; font-weight: 800; }
  .painel { position: absolute; left: 0; right: 0; bottom: 0; height: 380px; padding: 38px 54px;
    background: linear-gradient(120deg, #ff6a2f, #e8334a); color: #fff; border-radius: 48px 48px 0 0; }
  .nome { font-size: 42px; font-weight: 700; line-height: 1.18; display: -webkit-box; -webkit-line-clamp: 2;
    -webkit-box-orient: vertical; overflow: hidden; }
  .precos { display: flex; align-items: flex-end; gap: 28px; margin-top: 22px; }
  .de { font-size: 38px; opacity: .8; text-decoration: line-through; padding-bottom: 18px; }
  .por { font-size: 40px; font-weight: 700; padding-bottom: 18px; }
  .valor { font-size: 118px; font-weight: 900; line-height: 1; letter-spacing: -2px; }
  .extra { position: absolute; right: 54px; bottom: 40px; display: flex; gap: 14px; }
  .pill { background: #fff; color: #e8334a; border-radius: 999px; padding: 10px 24px; font-size: 30px; font-weight: 800; }
  .pill.obs { background: rgba(255,255,255,.18); color: #fff; }
  </style></head><body>
  <div class="foto">${foto ? `<img src="${esc(foto)}" alt="">` : ''}</div>
  ${desconto >= 5 ? `<div class="off"><b>${desconto}%</b><span>OFF</span></div>` : ''}
  <div class="selo"><i></i>${esc(String(marca).toUpperCase())}</div>
  <div class="painel">
    <div class="nome">${esc(nome)}</div>
    <div class="precos">
      ${o.precoOriginal ? `<div class="de">De ${esc(brl(o.precoOriginal))}</div>` : ''}
      <div class="por">Por</div><div class="valor">${esc(brl(o.preco))}</div>
    </div>
    <div class="extra">
      ${o.observacao ? `<span class="pill obs">${esc(o.observacao)}</span>` : ''}
      ${o.cupom ? `<span class="pill">Cupom ${esc(o.cupom)}</span>` : ''}
    </div>
  </div>
</body></html>`;
}
