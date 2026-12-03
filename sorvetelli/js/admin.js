// Painel de administração: edita produtos.json e envia fotos direto para o GitHub
// usando a API do GitHub com um token pessoal (salvo só no navegador).
(function () {
  const ARQ = "produtos.json";
  const PASTA_IMG = "img/produtos";
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const moeda = v => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  // ---------- configuração ----------
  // Descobre sozinho onde o site está. Ex.: https://fulano.github.io/sorvetelli/admin.html
  // pode ser o repositório "sorvetelli" OU a pasta "sorvetelli" dentro do repositório "fulano.github.io".
  function detectarRepo() {
    const h = location.hostname, partes = location.pathname.split("/").filter(Boolean);
    if (!partes.length || partes[partes.length - 1].includes(".")) partes.pop();
    if (h.endsWith(".github.io")) {
      const dono = h.replace(".github.io", "");
      const opcoes = [];
      if (partes.length) opcoes.push({ dono, repo: partes[0], pasta: partes.slice(1).join("/") });
      opcoes.push({ dono, repo: h, pasta: partes.join("/") });
      return opcoes;
    }
    return [];
  }
  let cfg = JSON.parse(localStorage.getItem("sorvetelli_cfg") || "null");

  function mostrarConfig() {
    const d = detectarRepo()[0] || {};
    $("cfg-dono").value = cfg?.dono || d.dono || "";
    $("cfg-repo").value = cfg?.repo || d.repo || "";
    $("cfg-pasta").value = cfg?.pasta ?? d.pasta ?? "";
    $("cfg-branch").value = cfg?.branch || "main";
    if (!$("cfg-dono").value || !$("cfg-repo").value) $("det-avancado").open = true;
    $("tela-config").classList.remove("oculto");
    $("tela-lista").classList.add("oculto");
    $("sair").classList.add("oculto");
  }

  $("cfg-salvar").onclick = async () => {
    const novo = {
      token: $("cfg-token").value.trim(), dono: $("cfg-dono").value.trim(),
      repo: $("cfg-repo").value.trim(), branch: $("cfg-branch").value.trim() || "main",
      pasta: $("cfg-pasta").value.trim().replace(/^\/+|\/+$/g, "")
    };
    if (!novo.token) return aviso("Cole o token do GitHub.", true);
    const b = $("cfg-salvar"); b.disabled = true; b.textContent = "Conectando...";
    try {
      // Testa o que foi digitado e, se não achar, as outras opções detectadas pela URL
      const tentar = [novo, ...detectarRepo().map(o => ({ ...novo, ...o }))].filter(o => o.dono && o.repo);
      let ultimoErro = new Error("Informe o usuário e o repositório.");
      cfg = null;
      for (const t of tentar) {
        cfg = t;
        try { await carregar(); ultimoErro = null; break; }
        catch (e) { ultimoErro = e; if (e.status !== 404) break; }
      }
      if (ultimoErro) throw ultimoErro;
      localStorage.setItem("sorvetelli_cfg", JSON.stringify(cfg));
      abrirLista(); aviso("Conectado ✔");
    } catch (e) { aviso(e.message, true); cfg = null; }
    b.disabled = false; b.textContent = "Conectar";
  };

  $("sair").onclick = () => {
    if (!confirm("Desconectar este aparelho? Você vai precisar colar o token de novo.")) return;
    localStorage.removeItem("sorvetelli_cfg"); cfg = null; mostrarConfig();
  };

  // ---------- API do GitHub ----------
  const noRepo = c => (cfg.pasta ? cfg.pasta + "/" : "") + c;
  async function api(caminho, opts = {}) {
    const r = await fetch(`https://api.github.com/repos/${cfg.dono}/${cfg.repo}/contents/${noRepo(caminho)}`, {
      ...opts,
      headers: { "Authorization": "Bearer " + cfg.token, "Accept": "application/vnd.github+json", ...(opts.headers || {}) }
    });
    if (!r.ok) {
      let msg = (await r.json().catch(() => ({}))).message || r.statusText;
      if (r.status === 401) msg = "Token inválido ou expirado.";
      if (r.status === 403) msg = "O token não tem permissão de escrita (Contents: Read and write).";
      if (r.status === 404) msg = "Repositório ou arquivo não encontrado. Confira usuário/repositório e se o token tem acesso a ele.";
      const err = new Error(msg); err.status = r.status; throw err;
    }
    return r.status === 204 ? null : r.json();
  }
  const b64Texto = t => {
    const bytes = new TextEncoder().encode(t); let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const textoB64 = b => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\n/g, "")), c => c.charCodeAt(0)));

  let dados = null, shaDados = null;

  async function carregar() {
    const j = await api(`${ARQ}?ref=${encodeURIComponent(cfg.branch)}&t=${Date.now()}`, { cache: "no-store" });
    dados = JSON.parse(textoB64(j.content)); shaDados = j.sha;
    dados.produtos ||= []; dados.categorias ||= [];
  }

  // Busca a versão mais nova, aplica a mudança e salva (evita sobrescrever edições feitas em outro aparelho)
  async function salvarDados(mudar, mensagem, tentativa = 0) {
    await carregar();
    mudar(dados);
    try {
      const r = await api(ARQ, {
        method: "PUT",
        body: JSON.stringify({ message: mensagem, content: b64Texto(JSON.stringify(dados, null, 2) + "\n"), sha: shaDados, branch: cfg.branch })
      });
      shaDados = r.content.sha;
    } catch (e) {
      if ((e.status === 409 || e.status === 422) && tentativa < 2) return salvarDados(mudar, mensagem, tentativa + 1);
      throw e;
    }
  }

  async function enviarImagem(caminho, base64) {
    await api(caminho, { method: "PUT", body: JSON.stringify({ message: "Foto: " + noRepo(caminho), content: base64, branch: cfg.branch }) });
  }
  async function apagarArquivo(caminho) {
    try {
      const j = await api(`${caminho}?ref=${encodeURIComponent(cfg.branch)}`);
      await api(caminho, { method: "DELETE", body: JSON.stringify({ message: "Remove " + noRepo(caminho), sha: j.sha, branch: cfg.branch }) });
    } catch (e) { /* se a foto já não existir, ignora */ }
  }

  // ---------- lista ----------
  function abrirLista() {
    $("tela-config").classList.add("oculto");
    $("tela-lista").classList.remove("oculto");
    $("sair").classList.remove("oculto");
    desenharLista();
  }

  function categorias() {
    const usadas = [...new Set(dados.produtos.map(p => p.categoria))];
    const ordem = dados.categorias.filter(c => usadas.includes(c));
    return ordem.concat(usadas.filter(c => !ordem.includes(c)));
  }

  function urlImagem(p) {
    // Usa o arquivo direto do repositório: aparece na hora, mesmo antes do site atualizar
    return p._local || `https://raw.githubusercontent.com/${cfg.dono}/${cfg.repo}/${cfg.branch}/${noRepo(p.imagem)}`;
  }

  function desenharLista() {
    const t = $("filtro").value.trim().toLowerCase();
    const html = categorias().map(c => {
      const itens = dados.produtos.filter(p => p.categoria === c &&
        (!t || (p.nome + " " + (p.descricao || "")).toLowerCase().includes(t)));
      if (!itens.length) return "";
      return `<div class="cat-admin">${esc(c)}</div>` + itens.map(p => `
        <div class="item ${p.esgotado ? "esgotado" : ""}">
          <div class="mini">${p.imagem ? `<img src="${esc(urlImagem(p))}" alt="">` : "🍦"}</div>
          <div class="txt"><b>${esc(p.nome)}${p.esgotado ? '<span class="selo">ESGOTADO</span>' : ""}</b><small>${p.preco != null ? moeda(p.preco) : "Consulte"}${p.descricao ? " · " + esc(p.descricao) : ""}</small></div>
          <div class="bts">
            <button data-esgotar="${esc(p.id)}" title="${p.esgotado ? "Voltar a vender" : "Marcar como esgotado"}">${p.esgotado ? "✅" : "🚫"}</button>
            <button data-editar="${esc(p.id)}" title="Editar">✏️</button>
            <button data-excluir="${esc(p.id)}" title="Excluir">🗑️</button>
          </div>
        </div>`).join("");
    }).join("");
    $("lista").innerHTML = html || `<p class="vazio">Nenhum produto.</p>`;
    $("lista-cats").innerHTML = categorias().map(c => `<option value="${esc(c)}">`).join("");
  }

  $("filtro").oninput = desenharLista;
  $("recarregar").onclick = async () => {
    try { await carregar(); desenharLista(); aviso("Lista atualizada"); } catch (e) { aviso(e.message, true); }
  };
  $("lista").onclick = e => {
    const ed = e.target.closest("[data-editar]"), ex = e.target.closest("[data-excluir]"), eg = e.target.closest("[data-esgotar]");
    if (eg) alternarEsgotado(dados.produtos.find(p => p.id === eg.dataset.esgotar));
    if (ed) abrirForm(dados.produtos.find(p => p.id === ed.dataset.editar));
    if (ex) excluir(dados.produtos.find(p => p.id === ex.dataset.excluir));
  };

  // ---------- formulário ----------
  let editando = null, fotoNova = null, removerFoto = false;

  function abrirForm(p) {
    editando = p || null; fotoNova = null; removerFoto = false;
    $("form-titulo").textContent = p ? "Editar produto" : "Novo produto";
    $("f-nome").value = p?.nome || "";
    $("f-cat").value = p?.categoria || "";
    $("f-preco").value = p?.preco != null ? String(p.preco).replace(".", ",") : "";
    $("f-desc").value = p?.descricao || "";
    $("f-cartaz").value = p ? (p.cartaz ?? "picoles") : "picoles";
    $("f-esgotado").checked = !!p?.esgotado;
    $("f-foto").value = "";
    mostrarPreview(p?.imagem ? urlImagem(p) : null);
    $("f-excluir").classList.toggle("oculto", !p);
    $("modal").classList.add("aberto");
    setTimeout(() => $("f-nome").focus(), 50);
  }
  function fecharForm() { $("modal").classList.remove("aberto"); }
  function mostrarPreview(src) {
    $("f-preview").innerHTML = src ? `<img src="${esc(src)}" alt="">` : "🍦";
    $("f-tirar-foto").classList.toggle("oculto", !src);
  }

  $("novo").onclick = () => abrirForm(null);
  $("f-cancelar").onclick = fecharForm;
  $("modal").onclick = e => { if (e.target === $("modal")) fecharForm(); };
  $("f-excluir").onclick = () => { fecharForm(); excluir(editando); };
  $("f-tirar-foto").onclick = () => { fotoNova = null; removerFoto = true; $("f-foto").value = ""; mostrarPreview(null); };

  // Reduz a foto (máx. 900px, JPEG) para o site ficar leve no celular
  $("f-foto").onchange = async e => {
    const arq = e.target.files[0]; if (!arq) return;
    try {
      const img = await new Promise((ok, erro) => {
        const i = new Image(); i.onload = () => ok(i); i.onerror = erro; i.src = URL.createObjectURL(arq);
      });
      const max = 900, esc2 = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * esc2); c.height = Math.round(img.height * esc2);
      const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL("image/jpeg", 0.82);
      fotoNova = dataUrl; removerFoto = false; mostrarPreview(dataUrl);
    } catch { aviso("Não consegui abrir essa imagem. Tente outra (JPG ou PNG).", true); }
  };

  const gerarId = () => "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const slug = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

  $("form").onsubmit = async e => {
    e.preventDefault();
    const nome = $("f-nome").value.trim(), categoria = $("f-cat").value.trim();
    const precoTxt = $("f-preco").value.trim().replace(/[R$\s]/g, "").replace(/\.(?=\d{3}(,|$))/g, "").replace(",", ".");
    if (precoTxt && isNaN(precoTxt)) return aviso("Preço inválido. Use por exemplo 12,90", true);
    const preco = precoTxt ? Math.round(parseFloat(precoTxt) * 100) / 100 : null;
    const descricao = $("f-desc").value.trim();

    const b = $("f-salvar"); b.disabled = true; b.textContent = "Publicando...";
    try {
      const id = editando?.id || gerarId();
      const antiga = editando?.imagem || "";
      let imagem = removerFoto ? "" : antiga;

      if (fotoNova) {
        imagem = `${PASTA_IMG}/${slug(nome) || "produto"}-${Date.now().toString(36)}.jpg`;
        await enviarImagem(imagem, fotoNova.split(",")[1]);
      }

      const prod = { id, nome, categoria, descricao, preco, imagem, cartaz: $("f-cartaz").value };
      if ($("f-esgotado").checked) prod.esgotado = true;
      await salvarDados(d => {
        const i = d.produtos.findIndex(p => p.id === id);
        if (i >= 0) d.produtos[i] = prod; else d.produtos.push(prod);
        if (!d.categorias.includes(categoria)) d.categorias.push(categoria);
      }, (editando ? "Edita: " : "Adiciona: ") + nome);

      if (antiga && antiga !== imagem) apagarArquivo(antiga);
      if (fotoNova) { const p = dados.produtos.find(x => x.id === id); if (p) p._local = fotoNova; }

      fecharForm(); desenharLista(); aviso("Publicado ✔ O site atualiza em ~1 minuto");
    } catch (err) { aviso("Erro: " + err.message, true); }
    b.disabled = false; b.textContent = "Salvar e publicar";
  };

  async function excluir(p) {
    if (!p || !confirm(`Excluir "${p.nome}"?`)) return;
    aviso("Excluindo...");
    try {
      await salvarDados(d => { d.produtos = d.produtos.filter(x => x.id !== p.id); }, "Remove: " + p.nome);
      if (p.imagem) apagarArquivo(p.imagem);
      desenharLista(); aviso("Excluído ✔");
    } catch (err) { aviso("Erro: " + err.message, true); }
  }

  async function alternarEsgotado(p) {
    if (!p) return;
    const novo = !p.esgotado;
    aviso(novo ? "Marcando como esgotado..." : "Voltando a vender...");
    try {
      await salvarDados(d => {
        const x = d.produtos.find(y => y.id === p.id);
        if (x) { if (novo) x.esgotado = true; else delete x.esgotado; }
      }, (novo ? "Esgotado: " : "Disponível: ") + p.nome);
      desenharLista(); aviso(novo ? "Esgotado ✔ Some do site em ~1 minuto" : "Disponível ✔ Volta ao site em ~1 minuto");
    } catch (err) { aviso("Erro: " + err.message, true); }
  }

  // ---------- dados da loja ----------
  $("btn-loja").onclick = () => {
    const l = dados.loja || {};
    $("l-whats").value = l.whatsapp || ""; $("l-end").value = l.endereco || "";
    $("l-hora").value = l.horario || ""; $("l-insta").value = l.instagram || "";
    const px = (dados.loja || {}).pix || {};
    $("px-tipo").value = px.tipo || "celular"; $("px-chave").value = px.chave || "";
    $("px-nome").value = px.nome || ""; $("px-cidade").value = px.cidade || "";
    $("px-teste").classList.add("oculto");
    $("modal-loja").classList.add("aberto");
  };
  const fecharLoja = () => $("modal-loja").classList.remove("aberto");
  $("l-cancelar").onclick = fecharLoja;
  $("modal-loja").onclick = e => { if (e.target === $("modal-loja")) fecharLoja(); };
  $("form-loja").onsubmit = async e => {
    e.preventDefault();
    const w = $("l-whats").value.trim();
    const dig = w.replace(/\D/g, "");
    if (w && (dig.length < 10 || dig.length > 13)) return aviso("WhatsApp inválido. Use DDD + número, ex: (51) 99999-9999", true);
    const pixNovo = { tipo: $("px-tipo").value, chave: $("px-chave").value.trim(), nome: $("px-nome").value.trim(), cidade: $("px-cidade").value.trim() };
    if (pixNovo.chave) {
      const erroPix = Pix.validarChave(pixNovo.chave, pixNovo.tipo);
      if (erroPix) return aviso("Pix: " + erroPix, true);
      if (!pixNovo.nome || !pixNovo.cidade) return aviso("Pix: preencha o nome do recebedor e a cidade.", true);
    }
    const b = $("l-salvar"); b.disabled = true; b.textContent = "Publicando...";
    try {
      await salvarDados(d => {
        d.loja = { ...(d.loja || {}), whatsapp: w, endereco: $("l-end").value.trim(), horario: $("l-hora").value.trim(), instagram: $("l-insta").value.trim(),
          pix: pixNovo.chave ? { ...pixNovo, chave: Pix.normalizarChave(pixNovo.chave, pixNovo.tipo) } : null };
      }, "Atualiza dados da loja");
      fecharLoja(); aviso("Publicado ✔ O site atualiza em ~1 minuto");
    } catch (err) { aviso("Erro: " + err.message, true); }
    b.disabled = false; b.textContent = "Salvar e publicar";
  };


  // Gera um Pix de R$ 0,01 para o lojista conferir se a chave está certa
  $("px-testar").onclick = () => {
    const t = { tipo: $("px-tipo").value, chave: $("px-chave").value.trim(), nome: $("px-nome").value.trim(), cidade: $("px-cidade").value.trim() };
    const erro = Pix.validarChave(t.chave, t.tipo) || (!t.nome || !t.cidade ? "Preencha o nome do recebedor e a cidade." : "");
    if (erro) return aviso("Pix: " + erro, true);
    const cod = Pix.payload({ ...t, valor: 0.01, txid: "TESTE", descricao: "Teste" });
    const q = qrcode(0, "M"); q.addData(cod); q.make();
    $("px-teste").innerHTML = `<div style="width:180px;margin:0 auto">${q.createSvgTag({ cellSize: 4, margin: 2, scalable: true })}</div>
      <p class="ajuda" style="color:var(--suave);font-size:.82rem">Pague R$ 0,01 com outro celular ou conta. Se aparecer o nome certo e o dinheiro cair, está tudo ok.</p>
      <textarea readonly rows="3" style="width:100%;font-size:.7rem;font-family:monospace">${cod}</textarea>`;
    $("px-teste").classList.remove("oculto");
  };

  // ---------- avisos ----------
  let tAviso;
  function aviso(msg, erro) {
    const a = $("aviso"); a.textContent = msg; a.classList.toggle("erro", !!erro); a.classList.add("mostrar");
    clearTimeout(tAviso); tAviso = setTimeout(() => a.classList.remove("mostrar"), erro ? 6000 : 3000);
  }

  // ---------- início ----------
  if (cfg?.token) {
    carregar().then(abrirLista).catch(e => { aviso(e.message, true); mostrarConfig(); });
  } else mostrarConfig();
})();
