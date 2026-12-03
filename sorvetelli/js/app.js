// Catálogo público: lê produtos.json, monta a página e o pedido pelo WhatsApp.
(function () {
  const EMOJI = {
    "Açaí": "🫐", "Sorvetes": "🍨", "Paleta mexicana": "🌮",
    "Picolé de fruta": "🍓", "Picolé de creme": "🥛"
  };
  const emoji = c => EMOJI[c] || "🍦";
  const moeda = v => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const temPreco = p => p.preco !== null && p.preco !== "" && p.preco !== undefined && !isNaN(p.preco);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const $ = id => document.getElementById(id);

  let dados = { loja: {}, categorias: [], produtos: [] };
  let catAtiva = "Todos", termo = "", whats = "";

  // ---------- carrinho (guardado no aparelho do cliente) ----------
  let carrinho = {};
  try { carrinho = JSON.parse(localStorage.getItem("sorvetelli_carrinho") || "{}"); } catch { carrinho = {}; }
  const guardar = () => { try { localStorage.setItem("sorvetelli_carrinho", JSON.stringify(carrinho)); } catch { } };

  const visiveis = () => dados.produtos.filter(p => !p.esgotado);

  function categorias() {
    const usadas = [...new Set(visiveis().map(p => p.categoria))];
    const ordem = (dados.categorias || []).filter(c => usadas.includes(c));
    return ordem.concat(usadas.filter(c => !ordem.includes(c)));
  }

  function desenharFiltros() {
    $("filtros").innerHTML = ["Todos", ...categorias()].map(c =>
      `<button class="chip ${c === catAtiva ? "ativo" : ""}" data-c="${esc(c)}">${esc(c)}</button>`).join("");
  }

  function controleQtd(p) {
    const q = carrinho[p.id] || 0;
    return q
      ? `<div class="qtd"><button data-menos="${esc(p.id)}" aria-label="Tirar um">−</button><span>${q}</span><button data-mais="${esc(p.id)}" aria-label="Pôr mais um">＋</button></div>`
      : `<button class="add" data-mais="${esc(p.id)}">＋ Adicionar</button>`;
  }

  function card(p) {
    const foto = p.imagem ? `<img src="${esc(p.imagem)}" alt="${esc(p.nome)}" loading="lazy">` : `<span class="sem">${emoji(p.categoria)}</span>`;
    return `<article class="card">
      <div class="foto">${foto}</div>
      <div class="info">
        <div class="nome">${esc(p.nome)}</div>
        ${p.descricao ? `<div class="desc">${esc(p.descricao)}</div>` : ""}
        <div class="rodape-card">
          <div class="preco ${temPreco(p) ? "" : "consulte"}">${temPreco(p) ? moeda(p.preco) : "Consulte"}</div>
          ${controleQtd(p)}
        </div>
      </div>
    </article>`;
  }

  function desenhar() {
    const t = termo.trim().toLowerCase();
    const lista = visiveis().filter(p =>
      (catAtiva === "Todos" || p.categoria === catAtiva) &&
      (!t || (p.nome + " " + (p.descricao || "") + " " + p.categoria).toLowerCase().includes(t)));
    $("catalogo").innerHTML = !lista.length ? `<p class="vazio">Nenhum produto encontrado.</p>` :
      categorias().map(c => {
        const itens = lista.filter(p => p.categoria === c);
        return itens.length ? `<section class="secao"><h2>${emoji(c)} ${esc(c)}</h2><div class="grade">${itens.map(card).join("")}</div></section>` : "";
      }).join("");
    desenharBarra();
  }

  // ---------- pedido ----------
  function itensPedido() {
    return Object.entries(carrinho)
      .map(([id, q]) => ({ p: dados.produtos.find(x => x.id === id && !x.esgotado), q }))
      .filter(i => i.p && i.q > 0);
  }
  function totais() {
    const itens = itensPedido();
    const qtd = itens.reduce((s, i) => s + i.q, 0);
    const total = itens.reduce((s, i) => s + (temPreco(i.p) ? i.p.preco * i.q : 0), 0);
    const semPreco = itens.some(i => !temPreco(i.p));
    return { itens, qtd, total, semPreco };
  }

  function desenharBarra() {
    const { qtd, total, semPreco } = totais();
    const barra = $("barra-pedido");
    if (!qtd) { barra.classList.add("oculto"); document.body.classList.remove("com-barra"); return; }
    barra.classList.remove("oculto"); document.body.classList.add("com-barra");
    $("barra-resumo").textContent = `${qtd} ${qtd === 1 ? "item" : "itens"}` + (total ? ` · ${moeda(total)}${semPreco ? " +" : ""}` : "");
  }

  function desenharSacola() {
    const { itens, total, semPreco } = totais();
    if (!itens.length) { fecharSacola(); return; }
    $("sacola-itens").innerHTML = itens.map(({ p, q }) => `
      <div class="linha-sacola">
        <div class="ls-nome"><b>${esc(p.nome)}</b><small>${temPreco(p) ? moeda(p.preco) + " cada" : "preço a consultar"}</small></div>
        <div class="qtd"><button data-menos="${esc(p.id)}">−</button><span>${q}</span><button data-mais="${esc(p.id)}">＋</button></div>
      </div>`).join("");
    $("sacola-total").innerHTML = total ? `Total: <b>${moeda(total)}</b>${semPreco ? "<small> + itens a consultar</small>" : ""}` : "<small>Valores a confirmar pela loja</small>";
    atualizarPagamento();
  }
  function abrirSacola() { desenharSacola(); $("sacola").classList.add("aberto"); }
  function fecharSacola() { $("sacola").classList.remove("aberto"); }

  function mudarQtd(id, delta) {
    carrinho[id] = Math.max(0, (carrinho[id] || 0) + delta);
    if (!carrinho[id]) delete carrinho[id];
    guardar(); desenhar();
    if ($("sacola").classList.contains("aberto")) desenharSacola();
  }

  function enviarPedido(pix) {
    const { itens, total, semPreco } = totais();
    if (!itens.length) return;
    const nome = $("cli-nome").value.trim(), obs = $("cli-obs").value.trim();
    const entrega = document.querySelector('input[name="entrega"]:checked')?.value || "";
    let msg = `Olá! Quero fazer um pedido na ${dados.loja?.nome || "Sorvetelli"} 🍦\n\n`;
    if (pix) msg += `*Pedido #${pix.codigo}*\n`;
    msg += itens.map(({ p, q }) => `• ${q}x ${p.nome}` + (temPreco(p) ? ` (${moeda(p.preco * q)})` : "")).join("\n");
    if (total) msg += `\n\n*Total: ${moeda(total)}*${semPreco ? " + itens a consultar" : ""}`;
    if (pix) msg += `\n💠 Pagamento: Pix de ${moeda(total)} – já paguei, envio o comprovante`;
    else if (pixDisponivel()) msg += `\nPagamento: na retirada / entrega`;
    if (entrega) msg += `\n${entrega}`;
    if (nome) msg += `\nNome: ${nome}`;
    if (obs) msg += `\nObs.: ${obs}`;
    try { localStorage.setItem("sorvetelli_cliente", nome); } catch { }
    // Sem número cadastrado, o WhatsApp abre para escolher o contato
    window.open(`https://wa.me/${whats}?text=${encodeURIComponent(msg)}`, "_blank");
  }

  // ---------- dados da loja ----------
  function desenharLoja() {
    const l = dados.loja || {};
    const partes = [];
    if (l.endereco) partes.push(`<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(l.endereco)}" target="_blank" rel="noopener">📍 ${esc(l.endereco)}</a>`);
    if (l.horario) partes.push(`<span>🕒 ${esc(l.horario)}</span>`);
    if (whats) partes.push(`<a href="https://wa.me/${whats}" target="_blank" rel="noopener">💬 WhatsApp</a>`);
    const insta = (l.instagram || "").replace(/^@|https?:\/\/(www\.)?instagram\.com\//g, "").replace(/\/$/, "");
    if (insta) partes.push(`<a href="https://instagram.com/${encodeURIComponent(insta)}" target="_blank" rel="noopener">📷 @${esc(insta)}</a>`);
    $("loja-info").innerHTML = partes.join("");
    $("loja-info").classList.toggle("oculto", !partes.length);
  }


  // ---------- Pix (QR Code estático com valor; sem custo e sem servidor) ----------
  let codigoPedido = "";
  const pixLoja = () => (dados.loja || {}).pix;
  function pixDisponivel() {
    const { total, semPreco } = totais();
    return !!(window.Pix && Pix.configurado(pixLoja()) && total > 0 && !semPreco);
  }
  function atualizarPagamento() {
    const ok = pixDisponivel();
    $("pagamento").classList.toggle("oculto", !ok);
    const pag = document.querySelector('input[name="pag"]:checked')?.value;
    $("sacola-enviar").textContent = ok && pag === "pix" ? "💠 Pagar com Pix" : "💬 Enviar pedido pelo WhatsApp";
  }
  function mostrarTela(t) {
    $("tela-pedido").classList.toggle("oculto", t !== "pedido");
    $("tela-pix").classList.toggle("oculto", t !== "pix");
  }
  function abrirPix() {
    const { total } = totais(), px = pixLoja();
    const letras = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    codigoPedido = Array.from({ length: 5 }, () => letras[Math.floor(Math.random() * letras.length)]).join("");
    const codigo = Pix.payload({ chave: px.chave, tipo: px.tipo, nome: px.nome, cidade: px.cidade, valor: total, txid: "PED" + codigoPedido, descricao: "Pedido " + codigoPedido });
    $("pix-valor").textContent = moeda(total);
    $("pix-codigo").textContent = "#" + codigoPedido;
    $("pix-copia").value = codigo;
    $("pix-recebedor").textContent = "Recebedor: " + px.nome;
    const q = qrcode(0, "M"); q.addData(codigo); q.make();
    $("pix-qr").innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    mostrarTela("pix");
    $("sacola").querySelector(".modal").scrollTop = 0;
  }

  // ---------- eventos ----------
  document.addEventListener("click", e => {
    const mais = e.target.closest("[data-mais]"), menos = e.target.closest("[data-menos]");
    if (mais) mudarQtd(mais.dataset.mais, 1);
    if (menos) mudarQtd(menos.dataset.menos, -1);
  });
  $("filtros").addEventListener("click", e => {
    const b = e.target.closest(".chip"); if (!b) return;
    catAtiva = b.dataset.c; desenharFiltros(); desenhar();
    window.scrollTo({ top: document.querySelector(".busca").offsetTop - 60, behavior: "smooth" });
  });
  $("busca").addEventListener("input", e => { termo = e.target.value; desenhar(); });
  $("barra-pedido").onclick = abrirSacola;
  $("sacola").onclick = e => { if (e.target === $("sacola")) fecharSacola(); };
  $("sacola-fechar").onclick = fecharSacola;
  $("sacola-limpar").onclick = () => { if (confirm("Limpar o pedido?")) { carrinho = {}; guardar(); fecharSacola(); desenhar(); } };
  $("sacola-enviar").onclick = () => {
    const pag = document.querySelector('input[name="pag"]:checked')?.value;
    if (pixDisponivel() && pag === "pix") abrirPix(); else enviarPedido(null);
  };
  $("barra-pedido").addEventListener("click", () => mostrarTela("pedido"));
  $("pagamento").addEventListener("change", atualizarPagamento);
  $("pix-voltar").onclick = () => mostrarTela("pedido");
  $("pix-fechar").onclick = () => { $("sacola").classList.remove("aberto"); mostrarTela("pedido"); };
  $("pix-paguei").onclick = () => enviarPedido({ codigo: codigoPedido });
  $("pix-copiar").onclick = () => {
    const t = $("pix-copia").value;
    const ok = () => { $("pix-copiar").textContent = "✔ Código copiado!"; setTimeout(() => $("pix-copiar").textContent = "📋 Copiar código Pix", 2500); };
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(ok).catch(() => {
      $("pix-copia").select(); try { document.execCommand("copy"); ok(); } catch { }
    });
  };
  try { $("cli-nome").value = localStorage.getItem("sorvetelli_cliente") || ""; } catch { }

  // "?v=" evita que o navegador mostre uma versão antiga depois de uma atualização
  fetch("produtos.json?v=" + Date.now(), { cache: "no-store" })
    .then(r => r.json())
    .then(d => {
      dados = d; dados.loja ||= {};
      whats = (dados.loja.whatsapp || "").replace(/\D/g, "");
      if (whats && whats.length <= 11) whats = "55" + whats; // número brasileiro sem o 55
      desenharLoja(); desenharFiltros(); desenhar();
    })
    .catch(() => { $("catalogo").innerHTML = `<p class="vazio">Não foi possível carregar os produtos.</p>`; });
})();
