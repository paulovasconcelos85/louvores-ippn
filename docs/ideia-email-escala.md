# Ideia: avisar por e-mail quem está na escala

Anotado em 11/12/2026. Nada disso foi implementado ainda.

## O pedido

Notificar por e-mail os integrantes da escala, a não ser que o sistema já faça isso.

## Já existe?

**Não. O sistema não envia nenhum e-mail de escala.** Hoje o aviso é manual: o
botão da tela de escalas copia o texto e abre o WhatsApp.

Existe só uma base pronta pela metade (conferida no código e nas migrações, não
no banco em produção):

| Peça | Situação |
|---|---|
| Tabelas `notifications`, `notification_deliveries`, `notification_preferences` | existem; o canal `email` já está previsto |
| Funções `notify_escala_assignment` e `notify_scale_published` | existem, mas nenhum gatilho nas migrações as chama |
| `src/app/api/internal/notifications/dispatch/route.ts` | só envia push para iPhone (APNs); filtra `canal = 'push'` |
| Cron da Vercel (`vercel.json`) | uma vez por dia, 12h UTC (8h em Manaus) |
| Página `/escala/[id]` | pronta, com o botão de confirmar presença: é o link do e-mail |
| Serviço de e-mail (Resend, SMTP...) | não há nenhum |

## Cuidados

- **Salvar a escala apaga e recria todas as funções** (`admin/escalas/[id]/page.tsx`,
  perto da linha 494). Enviar a cada inserção mandaria e-mail repetido a todos.
  É preciso guardar quem já foi avisado.
- Escala em rascunho não pode avisar ninguém: só `publicada`, e com data futura.
- Quem tem duas funções na mesma escala deve receber um e-mail só.
- `notify_escala_assignment` não olha o status da escala e só acha quem tem
  acesso ao sistema. Não dá para ligar como está.
- Nem todo integrante tem e-mail ou acesso; a tela deve mostrar quem ficou sem aviso.
- Não enviar em cadastros de teste.

## Sugestão de caminho

Começar simples, com um botão **"Avisar por e-mail"** na escala publicada:

1. Uma rota no servidor confere a permissão, busca os integrantes e envia.
2. Cada envio fica registrado; clicar de novo avisa só quem ainda não recebeu.
3. A tela mostra "8 avisados, 2 sem e-mail".

O e-mail leva dia, hora, função e o botão para `/escala/[id]`. O envio automático
ao publicar e um lembrete na véspera podem vir depois.

## Para decidir antes de começar

1. **Botão ou automático ao publicar?** Sugestão: botão primeiro.
2. **Serviço de e-mail.** Sugestão: Resend. Precisa de conta, de acesso ao DNS
   do domínio para validar o remetente e da chave em variável de ambiente na Vercel.
