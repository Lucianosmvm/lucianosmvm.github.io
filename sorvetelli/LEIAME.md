# Sorvetelli – Catálogo

- Catálogo público: `index.html` (lê `produtos.json`)
- Cartaz deitado (16:9) para freezer/TV ou impressão A3: `cartaz.html` (modo TV que se atualiza sozinho: `cartaz.html?tv`)
- Administração: `admin.html` – adicionar, editar e excluir produtos, com foto e preço.
  Cada alteração é gravada direto neste repositório pela API do GitHub; o site atualiza em ~1 minuto.

## Primeiro acesso ao admin (uma vez por aparelho)
1. Crie um token em https://github.com/settings/personal-access-tokens/new
   - Repository access: *Only select repositories* → `lucianosmvm.github.io`
   - Permissions › Contents: *Read and write*
2. Abra `/sorvetelli/admin.html`, cole o token e toque em **Conectar**. O repositório e a pasta são detectados sozinhos.
