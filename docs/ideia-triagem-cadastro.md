# Ideia: triagem antes de o cadastro entrar no banco

Anotado em 11/12/2026. Nada disso foi implementado ainda.

## O pedido

O cadastro que a pessoa faz livremente, de si e da família, não deve ir direto
para o rol. A administração confere antes e só então deixa entrar. Vale também
para **alteração feita pela própria pessoa** em cadastro que já existe.

Motivos:

- Perde-se o controle de quem são os membros.
- Já aconteceu de alguém cadastrar a si, depois o cônjuge, e ficar só o segundo,
  porque sobrepôs o primeiro.
- A pessoa se cadastra e a administração só descobre se passar o olho na lista.

## Como é hoje

Conferido no código e nas migrações, não no banco em produção. São três portas,
e as três gravam direto:

| Porta | O que faz | Onde |
|---|---|---|
| Formulário público `/cadastro` | cria a pessoa já ativa; cada filho vai como um cadastro à parte | `src/app/api/cadastro-publico/route.ts` |
| Link individual `/completar/{token}` | altera a pessoa e os filhos e cria filhos novos | `src/app/api/completar-cadastro/route.ts` |
| Tela Perfil (com login) | altera nome e telefone direto na tabela `pessoas` | `src/app/(sistema)/perfil/page.tsx` |

Nenhuma delas avisa a administração.

Cadastro novo com e-mail ainda inédito também **cria um registro de acesso ao
sistema** na hora, pelo gatilho `sincronizar_acesso_pessoa_por_email`.

## Sobre a sobreposição

- **No formulário público, a causa foi retirada em 10/07/2026** (commit `8bfeac3`).
  Antes, e-mail repetido era tratado como "a mesma pessoa" e o casal que usava um
  e-mail só se sobrepunha. Hoje sempre cria pessoa nova. O efeito contrário é
  que quem preenche duas vezes fica duplicado.
- **No link individual ainda pode acontecer:** o nome é editável. Se o cônjuge
  abrir o link da esposa e preencher com os dados dele, o cadastro dela é trocado.

## Sugestão de caminho

1. **Tabela de espera** (`cadastros_pendentes`), separada de `pessoas`: igreja,
   origem, tipo (novo ou alteração), pessoa alterada, dados enviados, situação
   (pendente, aprovado, recusado), quem decidiu e quando. Separada, o pendente não
   aparece em rol, aniversariantes ou escalas, nem dispara o gatilho de acesso.
2. **As três portas passam a gravar nela.** A pessoa vê "Recebemos seu cadastro;
   a liderança vai conferir".
3. **Tela "Cadastros a conferir"** no admin, com o número de pendentes no painel:
   - cadastro novo: mostra os dados e os **possíveis repetidos** (nome, nascimento,
     telefone ou e-mail iguais);
   - alteração: mostra **antes e depois**, campo a campo, com alerta se o nome mudou;
   - a família enviada junta aparece junta.
4. **Decisão:** aprovar como pessoa nova, juntar a um cadastro existente ou recusar.
   Só na aprovação os dados entram em `pessoas`.

## Cuidados

- **Fechar também no banco.** A regra `pessoas_update_self_or_admin` deixa a pessoa
  logada alterar o próprio registro. Mudar só a tela não basta.
- **Alteração que envelheceu:** se a administração mexer na ficha enquanto há
  pendência, aprovar não pode desfazer isso. Aplicar só os campos que a pessoa mudou.
- **Token do link:** hoje ele é trocado ao salvar. Decidir se a pessoa pode reenviar
  enquanto espera, sem criar pendências repetidas.
- **LGPD:** a espera guarda dados de saúde e de crianças. Só quem aprova naquela
  igreja pode ver, e os recusados devem ser apagados depois de um prazo.
- O que a administração cadastra no admin continua entrando direto.
- Atualizar a ajuda (`src/app/ajuda/conteudo-*.ts`, nos três idiomas).

## Já decidido

- **Quem aprova:** administração, pastor e secretaria (há igrejas que usam secretaria),
  cada um na sua igreja.

## Para decidir antes de começar

1. **Toda alteração passa pela triagem, até telefone?** Pelo pedido, sim.
2. **Como avisar a administração?** Sugestão: contador no painel primeiro; e-mail
   depois, junto com a ideia de `docs/ideia-email-escala.md`.
3. **Por quanto tempo guardar os recusados?** Sugestão: 30 dias.
