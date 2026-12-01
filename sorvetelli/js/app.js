// Catálogo público: lê produtos.json e monta a página.
(function () {
  const EMOJI = {
    "Açaí": "🫐", "Sorvetes": "🍨", "Paleta mexicana": "🌮",
    "Picolé de fruta": "🍓", "Picolé de creme": "🥛"
  };
  const emoji = c => EMOJI[c] || "🍦";
  const moeda = v => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const esc = s => String(s ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

  let dados = { categorias: [], produtos: [] };
  let catAtiva = "Todos";
  let termo = "";

  const $cat = document.getElementById("catalogo");
  const $fil = document.getElementById("filtros");

  function categorias() {
    const usadas = [...new Set(dados.produtos.map(p => p.categoria))];
    const ordem = (dados.categorias || []).filter(c => usadas.includes(c));
    return ordem.concat(usadas.filter(c => !ordem.includes(c)));
  }

  function desenharFiltros() {
    const cats = ["Todos", ...categorias()];
    $fil.innerHTML = cats.map(c =>
      `<button class="chip ${c === catAtiva ? "ativo" : ""}" data-c="${esc(c)}">${esc(c)}</button>`).join("");
  }

  function card(p) {
    const foto = p.imagem
      ? `<img src="${esc(p.imagem)}" alt="${esc(p.nome)}" loading="lazy">`
      : `<span class="sem">${emoji(p.categoria)}</span>`;
    const temPreco = p.preco !== null && p.preco !== "" && !isNaN(p.preco);
    return `<article class="card">
      <div class="foto">${foto}</div>
      <div class="info">
        <div class="nome">${esc(p.nome)}</div>
        ${p.descricao ? `<div class="desc">${esc(p.descricao)}</div>` : ""}
        <div class="preco ${temPreco ? "" : "consulte"}">${temPreco ? moeda(p.preco) : "Consulte o preço"}</div>
      </div>
    </article>`;
  }

  function desenhar() {
    const t = termo.trim().toLowerCase();
    const lista = dados.produtos.filter(p =>
      (catAtiva === "Todos" || p.categoria === catAtiva) &&
      (!t || (p.nome + " " + (p.descricao || "") + " " + p.categoria).toLowerCase().includes(t)));

    if (!lista.length) { $cat.innerHTML = `<p class="vazio">Nenhum produto encontrado.</p>`; return; }

    $cat.innerHTML = categorias()
      .map(c => {
        const itens = lista.filter(p => p.categoria === c);
        if (!itens.length) return "";
        return `<section class="secao"><h2>${emoji(c)} ${esc(c)}</h2><div class="grade">${itens.map(card).join("")}</div></section>`;
      }).join("");
  }

  $fil.addEventListener("click", e => {
    const b = e.target.closest(".chip"); if (!b) return;
    catAtiva = b.dataset.c; desenharFiltros(); desenhar();
    window.scrollTo({ top: document.querySelector(".busca").offsetTop - 60, behavior: "smooth" });
  });
  document.getElementById("busca").addEventListener("input", e => { termo = e.target.value; desenhar(); });

  // "?v=" evita que o navegador mostre uma versão antiga depois de uma atualização
  fetch("produtos.json?v=" + Date.now(), { cache: "no-store" })
    .then(r => r.json())
    .then(d => {
      dados = d;
      const w = (d.loja && d.loja.whatsapp || "").replace(/\D/g, "");
      if (w) {
        const a = document.getElementById("whats");
        a.href = "https://wa.me/" + w + "?text=" + encodeURIComponent("Olá! Vi o catálogo da Sorvetelli e quero fazer um pedido.");
        a.classList.remove("oculto");
      }
      desenharFiltros(); desenhar();
    })
    .catch(() => { $cat.innerHTML = `<p class="vazio">Não foi possível carregar os produtos.</p>`; });
})();
