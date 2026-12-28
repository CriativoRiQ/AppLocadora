# Locadora digital

Contrato de locação de veículos sem papel, vendido com a marca de cada locadora. Um servidor atende todas as empresas.

## Testar no computador

1. Instale o Node.js 22.13 ou mais novo.
2. Nesta pasta, rode `npm start`. Não há pacotes para instalar.
3. Na primeira vez, o terminal mostra a senha do painel do revendedor. Guarde: ela não aparece de novo.
4. Abra `http://localhost:3000/admin`, entre com o usuário `admin` e crie uma locadora.
5. A locadora usa `http://localhost:3000/nome-da-locadora/`.

`npm test` roda o teste do fluxo completo em uma pasta temporária.

## Onde ficam os dados

| Arquivo | Conteúdo |
|---|---|
| `dados/mestre.db` | Suas locadoras, planos e seu acesso |
| `dados/locadoras/<nome>.db` | Banco exclusivo de cada locadora: clientes, carros, contratos, fotos e assinaturas |
| `dados/backups/<data>/` | Cópia diária automática de todos os bancos (14 dias) |

O banco é SQLite. Para restaurar: pare o servidor, apague os arquivos `<nome>.db-wal` e `<nome>.db-shm`, copie o backup por cima de `<nome>.db` e ligue de novo.

**Os backups ficam no mesmo servidor.** Copie a pasta `dados/backups` todo dia para outro lugar (por exemplo, com `rclone` para um armazenamento em nuvem). Sem isso, perder o servidor é perder tudo.

## Colocar no ar

Use um servidor próprio (VPS) com disco permanente. Hospedagem que apaga o disco a cada publicação não serve, porque os bancos são arquivos.

1. Copie esta pasta para o servidor, em `/opt/locadora`, e crie um usuário de sistema `locadora` que seja dono dela.
2. Crie `/etc/systemd/system/locadora.service`:

```ini
[Service]
User=locadora
WorkingDirectory=/opt/locadora
Environment=PORT=3000 TRUST_PROXY=1 SENHA_MESTRE=troque-esta-senha
ExecStart=/usr/bin/node --no-warnings server.js
Restart=always
[Install]
WantedBy=multi-user.target
```

3. Ative com `systemctl enable --now locadora`.
4. Coloque HTTPS na frente com o Caddy (`/etc/caddy/Caddyfile`):

```
seudominio.com.br, app.locadora-cliente.com.br {
    reverse_proxy localhost:3000
}
```

5. Bloqueie a porta 3000 no firewall. Só o Caddy deve acessá-la.

Domínio próprio: aponte o DNS do cliente para o servidor, inclua o domínio no Caddyfile e preencha "Domínio próprio" no painel.

| Variável | Para que serve | Padrão |
|---|---|---|
| `PORT` | Porta do servidor | 3000 |
| `DADOS` | Pasta dos bancos | `./dados` |
| `SENHA_MESTRE` | Senha inicial do painel, usada só na primeira vez | sorteada |
| `TRUST_PROXY` | Use `1` somente atrás do Caddy ou Nginx | desligado |
| `DIAS_BACKUP` | Dias de backup guardados | 14 |

## GitHub

- Guarde esta pasta em um repositório **privado**. O `.gitignore` impede que a pasta `dados/`, com CPF e CNH de clientes, seja enviada.
- A cada envio, o GitHub roda os testes sozinho (aba Actions).
- O GitHub Pages só hospeda páginas sem servidor. Ele serve para a demonstração (`npm run demo` gera os arquivos em `demo/saida`), não para o sistema com banco de dados.
- Para o sistema real, conecte o repositório privado a uma hospedagem Node com disco permanente. Comando de início: `npm start`. Variáveis: `DADOS` com a pasta do disco permanente, `TRUST_PROXY=1` e `SENHA_MESTRE`. Rode uma única instância.

## Antes de vender

- **Cláusulas:** o texto padrão é um ponto de partida. Um advogado deve revisar, e cada locadora pode trocar o texto em Mais > Marca e contrato.
- **Assinatura:** o sistema guarda nome, data, IP, desenho da assinatura e um código que acusa alteração do documento. É assinatura eletrônica sem certificado ICP-Brasil e sem confirmação de identidade por SMS ou selfie. O código detecta alterações, mas não impede que alguém com acesso total ao servidor refaça o registro inteiro.
- **LGPD:** há CPF, CNH e endereço nos bancos. Tenha contrato de tratamento de dados com cada locadora, política de privacidade e regra de exclusão. Os arquivos não são criptografados pelo sistema: use disco criptografado.
- **Cobrança:** o painel registra a mensalidade e suspende o acesso, mas não emite cobrança.

## Não incluído nesta versão

Cobrança automática da mensalidade, emissão de nota fiscal, pagamento por cartão, integração com Detran, uso sem internet e recuperação de senha por e-mail (o administrador define uma nova).

## Código

- `public/core.js`: regras de negócio, usadas pelo servidor e pela demonstração
- `public/app.js`, `public/app.css`: telas
- `server.js`: servidor, acesso, bancos e backup
- `demo/`: demonstração sem servidor (`npm run demo`)
