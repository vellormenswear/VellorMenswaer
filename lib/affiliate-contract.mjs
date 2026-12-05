import {isBrazilianDocument,formatBrazilianDocument} from './store-identity.mjs';
export const CONTRACT_VERSION='2026-12-05-draft-3';
export const CONTRACT_TEXT=`CONTRATO DE AFILIAÇÃO COMERCIAL AUTÔNOMA E REMUNERAÇÃO POR COMISSÃO — VELLORWEAR

1. Objeto: divulgação independente dos produtos da VellorWear mediante cupom personalizado.
2. Autonomia: sem jornada, subordinação, metas obrigatórias, exclusividade ou salário fixo. Nenhuma cláusula afasta direitos reconhecidos legalmente se presentes os requisitos de vínculo de emprego.
3. Cadastro: convite administrativo, conta de cliente, chave Pix, cupom escolhido e aceite eletrônico. A ativação depende da aprovação do ADM.
4. Cupom: desconto de 5% sobre os produtos, sem frete.
5. Comissão: 10% sobre o valor efetivamente pago pelas camisetas e pelos casacos originais VellorWear em vendas atribuídas ao cupom, excluído o frete. Não há comissão por compras pessoais nem por produtos de revenda ou demais categorias. Vendas não confirmadas, canceladas ou estornadas não geram comissão.
6. Repasse: Pix na chave cadastrada, 10 dias corridos após a entrega confirmada do pedido. O afiliado poderá consultar as vendas e pagamentos na conta.
7. Benefício pessoal: afiliado aprovado recebe 10% de desconto somente sobre camisetas e casacos originais VellorWear, sem frete, e não pode utilizar nenhum cupom.
8. Obrigações: publicidade verdadeira, identificação da divulgação comercial, respeito à marca e à legislação; a VellorWear registra as vendas e efetua os pagamentos devidos.
9. Privacidade: acesso restrito às informações necessárias à conferência das próprias vendas; vedado uso para outras finalidades ou compartilhamento indevido, conforme a LGPD.
10. Tributos: cada parte responde pelas obrigações legais que lhe competem, inclusive retenções legalmente exigidas.
11. Vigência: indeterminada após aceite e aprovação, podendo ser encerrada pelas partes, preservados os direitos legitimamente constituídos.
12. Aceite: o registro eletrônico da versão e do horário comprova a manifestação de concordância. Aplica-se a legislação brasileira e o foro legalmente competente.`;

export function affiliateApplicant(raw,user=null){
 const name=String(user?user.full_name??user.name??'':raw?.name??'').trim().slice(0,120);
 const email=String(user?user.email??'':raw?.email??'').trim().toLowerCase().slice(0,250);
 const document=String(raw?.document??'').trim().replace(/\D/g,'');
 const address=String(raw?.address??'').trim().slice(0,400);
 return {name,email,document,address,complete:name.length>=3&&/^\S+@\S+\.\S+$/.test(email)&&isBrazilianDocument(document)&&Boolean(address)};
}
export function affiliateContractWithApplicant(text,applicant){
 return text+'\n\nAfiliado: '+applicant.name+'\nCPF/CNPJ: '+(formatBrazilianDocument(applicant.document)||applicant.document)+'\nEndereço: '+applicant.address+'\nE-mail: '+applicant.email;
}
