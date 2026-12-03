# Confirmação de presença por QR Code (Google Apps Script)

O QR Code de cada apresentação aparece **só no projetor**, em
`https://mostracientec.com.br/projetor` (com a senha da organização). Ele
muda a cada 30 segundos. O participante lê o código, informa matrícula
(opcional), nome completo e e-mail, e o site envia os dados a este script,
que grava uma linha na aba **Registros** de uma planilha do Google da conta
**ufsc.cientec@gmail.com**.

`https://mostracientec.com.br/organizacao` mostra os presentes por
apresentação e baixa a planilha `.xlsx`.

## Por que só quem está na sala consegue marcar presença

1. **QR Code que muda a cada 30 s.** O código vale pelo giro atual e pelo
   anterior, ou seja, no máximo 1 minuto depois de aparecer no telão. Uma foto
   encaminhada para quem está fora da sala chega vencida.
2. **Passe de 15 minutos.** Ao abrir o link do QR Code, o celular recebe um
   passe assinado, ligado àquele aparelho, para preencher o formulário com
   calma. O passe não funciona em outro aparelho.
3. **Um celular, uma pessoa por apresentação.** Quem está na sala não consegue
   marcar a presença de colegas pelo próprio celular.
4. **Sem projetor, sem código.** Os códigos só são gerados enquanto o
   `/projetor` está aberto com o QR Code visível. Com o QR Code oculto, ninguém
   confirma presença naquela apresentação.
5. **Horário.** Fora de 30 min antes do início até 60 min depois do fim, o
   código é recusado.

Limite: alguém na sala pode transmitir o telão ao vivo, por videochamada, para
uma pessoa de fora. Nenhuma solução baseada só no celular impede isso. Se for
preciso, confira por amostragem os nomes da planilha durante a apresentação.

## Publicar (uma vez)

1. Em <https://sheets.google.com>, **logado em ufsc.cientec@gmail.com**, crie
   uma planilha em branco chamada `Presenças - Mostra CIENTEC 2026`.
2. Na planilha: **Extensões → Apps Script**. Renomeie o projeto para
   `Mostra CIENTEC - presença`.
3. Apague o conteúdo de `Código.gs`, cole o conteúdo de [`Code.gs`](Code.gs) e
   salve (Ctrl+S).
4. **Configurações do projeto** (engrenagem, à esquerda) → **Propriedades do
   script** → **Adicionar propriedade do script**:
   - Propriedade: `CHAVE_ORGANIZACAO`
   - Valor: uma senha longa, só da organização (ex.: três palavras e um
     número). É ela que se digita em `/projetor` e `/organizacao`.
   - **Salvar propriedades do script**.
   - A propriedade `SEGREDO_QR` é criada sozinha no primeiro uso. Não a
     compartilhe.
5. **Implantar → Nova implantação** → engrenagem → **App da Web**:
   - Descrição: `Presença por QR Code`
   - Executar como: **Eu (ufsc.cientec@gmail.com)**
   - Quem pode acessar: **Qualquer pessoa**
6. **Implantar** → **Autorizar acesso** → escolha a conta → em "O Google não
   verificou este app" clique em **Avançado → Acessar (não seguro)** (é o
   próprio script da conta) → **Permitir** (acesso a planilhas).
7. Copie a **URL do app da Web** (termina em `/exec`).

## Ligar o site ao script

Cole a URL em `PRESENCE_ENDPOINT`, em `src/content.js`, e publique (commit e
push no `main`). Enquanto estiver vazio, a página de presença avisa que o
registro ainda não está disponível.

## No dia: projetor

1. No computador do projetor, abra `https://mostracientec.com.br/projetor`
   no **Chrome ou Edge** e digite a senha. A apresentação do horário já vem
   selecionada; confira na lista.
2. Escolha como mostrar:
   - **Janela flutuante**: uma janela pequena que fica **por cima dos slides**
     (inclusive do PowerPoint em tela cheia). Arraste-a para um canto da tela
     do projetor.
   - **Tela cheia**: o QR Code ocupa o telão (bom no início e no fim da
     apresentação).
3. **Ocultar QR Code** suspende a confirmação; **Mostrar QR Code** reabre.
   Mostre no início e no fim de cada apresentação, ou deixe a janela
   flutuante no canto o tempo todo.
4. A página precisa de internet: ela busca um código novo a cada 30 s.

## Testar antes do evento

Fora do horário, o script recusa a presença. Para testar:

1. Em **Propriedades do script**, adicione `JANELA_LIVRE` com valor `sim`.
2. Abra `/projetor`, leia o QR Code com o celular e confirme a presença. Veja
   a linha nova na aba **Registros**.
3. Em `/organizacao`, baixe a planilha.
4. **Apague as linhas de teste** da aba **Registros** (mantenha o cabeçalho) e
   **remova `JANELA_LIVRE`**.

No dia, se a programação atrasar mais de uma hora, `JANELA_LIVRE = sim` libera
o horário até você removê-la. O QR Code do projetor continua obrigatório.

## Mudança de horário ou de apresentação

Altere `SESSOES` em `Code.gs` **e** o item correspondente em
`src/content.js` (o `checkin` é o id da apresentação). Depois, em **Implantar →
Gerenciar implantações → editar (lápis) → Versão: Nova versão → Implantar**.
Assim a URL continua a mesma. Uma "Nova implantação" gera outra URL, que
teria de ser trocada no site.
