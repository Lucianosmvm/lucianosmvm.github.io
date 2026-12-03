// Gera o código "Pix copia e cola" (BR Code estático, padrão do Banco Central) com valor e identificador do pedido.
// Não usa servidor nem tem custo: o dinheiro vai direto para a chave Pix da loja.
window.Pix = (function () {
  const semAcento = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7E]/g, "").trim();
  const campo = (id, valor) => id + String(valor.length).padStart(2, "0") + valor;

  function crc16(txt) {
    let crc = 0xFFFF;
    for (let i = 0; i < txt.length; i++) {
      crc ^= txt.charCodeAt(i) << 8;
      for (let j = 0; j < 8; j++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
  }

  // Deixa a chave no formato que o Pix exige
  function normalizarChave(chave, tipo) {
    let c = String(chave || "").trim();
    if (tipo === "email") return c.toLowerCase();
    if (tipo === "celular") {
      let d = c.replace(/\D/g, "");
      if (d.length <= 11) d = "55" + d;
      return "+" + d;
    }
    if (tipo === "cpf" || tipo === "cnpj" || tipo === "documento") return c.replace(/\D/g, "");
    return c; // chave aleatória
  }

  function validarChave(chave, tipo) {
    const c = normalizarChave(chave, tipo);
    if (!c) return "Informe a chave Pix.";
    if (tipo === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)) return "E-mail inválido.";
    if (tipo === "celular" && !/^\+55\d{10,11}$/.test(c)) return "Celular inválido. Use DDD + número.";
    if ((tipo === "cpf" || tipo === "cnpj" || tipo === "documento") && !/^(\d{11}|\d{14})$/.test(c)) return "CPF deve ter 11 números e CNPJ 14.";
    if (tipo === "aleatoria" && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c)) return "Chave aleatória inválida (formato 8-4-4-4-12).";
    return "";
  }

  function payload({ chave, tipo, nome, cidade, valor, txid, descricao }) {
    const k = normalizarChave(chave, tipo);
    let conta = campo("00", "br.gov.bcb.pix") + campo("01", k);
    const desc = semAcento(descricao).slice(0, 40);
    if (desc && conta.length + desc.length + 4 <= 99) conta += campo("02", desc);
    const id = (semAcento(txid).replace(/[^A-Za-z0-9]/g, "").slice(0, 25)) || "***";
    let p = campo("00", "01") + campo("26", conta) + campo("52", "0000") + campo("53", "986");
    if (valor && Number(valor) > 0) p += campo("54", Number(valor).toFixed(2));
    p += campo("58", "BR") + campo("59", semAcento(nome).slice(0, 25) || "LOJA") + campo("60", semAcento(cidade).slice(0, 15) || "BRASIL");
    p += campo("62", campo("05", id));
    p += "6304";
    return p + crc16(p);
  }

  const configurado = pix => !!(pix && pix.chave && pix.nome && pix.cidade);

  return { payload, normalizarChave, validarChave, configurado, crc16 };
})();
