# VELLOR MENSWEAR

Loja de moda masculina. Next.js 15, React 19, Vercel e Neon PostgreSQL.

## Operação

- A VELLOR recebe o pagamento integral pelo checkout oficial InfinitePay (Pix/cartões). O servidor consulta a confirmação oficial antes de criar o pedido.
- Clientes, ADM e Super ADM podem comprar. A validação de estoque, preço, cupom e endereço é a mesma para todos.
- Repasse manual via Pix ao fornecedor após conferência administrativa. Cada grupo pode avançar independentemente, sem divulgar a relação de fornecimento ao comprador.
- Cancelamento e estorno confirmado são operações distintas; comprovantes e histórico financeiro são preservados.
- Chamados possuem conversas persistentes. Alterações de tamanho antes da postagem mantêm o valor pago e exigem ciência do fornecedor.
- Catálogo e imagens de produtos vêm exclusivamente do banco; não existe catálogo de demonstração como alternativa à API.
- Credenciais de serviços ficam nas variáveis de ambiente da Vercel. Use .env.example como referência. Ative a cobrança somente após homologação: INFINITEPAY_CHECKOUT_ENABLED=true e STORE_OPEN_FOR_ORDERS=true. SITE_URL deve ser https://vellormenswear.com.br.

## Desenvolvimento
```sh
npm install
npm test
npm run build
```

Migrações SQL históricas permanecem versionadas, sem execução de pagamentos pelos provedores aposentados. Nunca apague registros financeiros para limpar o catálogo. Use backup e uma operação de manutenção específica, conferindo contas administrativas e pendências de pagamento.

Rotas administrativas: /admin, /admin/fornecedores, /admin/financeiro, /admin/infinitepay, /admin/atendimento. Rotas comerciais: /, /conta, /finalizar, /pagamento/grupos.

## Regra visual permanente — gradientes institucionais

- Todos os gradientes institucionais devem usar `--vll-brand-gradient` ou as mesmas variáveis `--season-left`, `--season-mid` e `--season-right` quando a geometria da transição exigir stops próprios. A paleta padrão aprovada é verde, centro escuro e vinho. Campanhas temáticas ativas herdam exclusivamente as cores já definidas no tema; desativar a campanha restaura a paleta padrão.
- Não fixar novamente cores de gradientes institucionais em botões, cabeçalhos, rodapés, atendimento ou painéis. Preservar as transições, dimensões, fontes, estados de interação, cores semânticas e fundos neutros não institucionais. Não modificar regras de promoção, preços ou pagamentos para aplicar um tema.
