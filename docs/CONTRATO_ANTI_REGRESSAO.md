# Contrato anti-regressão — VellorWear

Baseline: `cbd952b0cc83432ab9d7efb36d9a3e0b67168bc8`.

## Regras obrigatórias
- Partir do SHA efetivamente publicado, confirmar domínio e deployment antes de cada mudança.
- Preservar identidade visual, catálogo, preços, estoque, pedidos, pagamentos, fornecedores, afiliados e atendimento.
- Preservar equivalência de permissões admin e super_admin conforme comportamento aprovado; impedir alterações indevidas de contas privilegiadas.
- Calcular valores, descontos e frete no servidor; manter idempotência e autenticação de webhooks.
- Preservar reajuste automático de custo YouDraw, margem e final de preço ,90, bem como deduplicação de notificações.
- Não executar testes de escrita, migrações ou limpeza de dados sobre produção. Usar banco isolado e credenciais de teste; bloquear integrações reais durante testes de compra.
- Não registrar segredos ou dados pessoais em Git, logs ou arquivos de backup públicos.

## Portões de publicação
1. Registrar SHA, deployment, ponto de recuperação do banco e plano de rollback.
2. Revisar diff e executar `npm test` em ambiente isolado.
3. Revisar scripts de build antes de executar, especialmente migração, limpeza e integrações externas; nunca apontar QA ao banco de produção.
4. Validar Preview: navegação mobile/desktop, catálogo, carrinho, checkout simulado, permissões, fornecedores, reajuste e notificações, páginas institucionais e SEO.
5. Registrar resultados e exigir aprovação antes de promover para produção.
6. Validar domínio, respostas HTTP e fluxos críticos após publicação; diante de regressão, reverter código para deployment conhecido e avaliar compatibilidade de banco antes de qualquer restauração.

## Evidências
Registrar no Drive SHA testado, testes executados, resultados, limitações, deployment de Preview e referência de rollback. Ausência de evidência não equivale a aprovação.

Este contrato documenta os portões; sua aplicação automática depende de CI e regras de proteção efetivamente configuradas.
