# Gestacolhe Portal

Frontend Angular do portal interno de acolhimento obstétrico. A fila da unidade dá acesso ao cadastro de pacientes, à triagem e ao registro SBAR. O perfil de administração também gerencia os vínculos da equipe.

## Executar localmente

```sh
npm ci
npm start
```

Abra `http://localhost:4200` e selecione **Entrar com conta institucional**. A configuração padrão envia as requisições para `http://localhost:8080/api/v1`. Inicie o backend conforme o README do repositório `gestacolhe`. O CORS padrão da API aceita a origem `http://localhost:4200`.

Use o botão com ícone de sol ou lua para alternar entre os temas claro e escuro. Na primeira visita, o portal segue a preferência do sistema. A escolha fica no navegador e é compartilhada pelas telas do portal e do Keycloak quando ambas usam o mesmo host, como no ambiente local.

## Configurar o login institucional

O arquivo `src/assets/portal-config.json` usa o emissor local padrão do backend, `http://localhost:8180/realms/gestacolhe`, e usa o cliente público local `gestacolhe-local`. No provedor OIDC, habilite Authorization Code com PKCE S256 e permita a origem `http://localhost:4200` para chamadas ao endpoint de token. Cadastre `http://localhost:4200/`, incluindo a barra final, como URL de retorno de login e de saída. O token deve conter a audiência aceita pelo backend, `gestacolhe-api` por padrão, e a conta deve ter vínculo ativo na unidade.

Se o ambiente usar outro provedor, ajuste `clientId`, `authorizationEndpoint`, `tokenEndpoint`, `endSessionEndpoint` e `scope` no arquivo de configuração. Em produção, use HTTPS e configure o servidor para servir `index.html` nas rotas Angular. O arquivo contém somente parâmetros públicos.

### Tela de login Gestacolhe

O tema está em `keycloak/themes/gestacolhe`. O botão **Entrar com conta institucional** abre o formulário personalizado servido pelo Keycloak na porta 8180. O provedor recebe as credenciais e devolve o código de autorização ao portal.

Para manter o tema ao recriar o contêiner, use `keycloak/compose.theme.yml` como complemento do Compose local. Execute na raiz deste frontend com o repositório do backend em `../../gestacolhe`:

```sh
GESTACOLHE_THEME_DIR="$PWD/keycloak/themes/gestacolhe" docker compose \
  -p gestacolhe-local-oidc \
  -f ../../gestacolhe/.local/keycloak-compose.yml \
  -f keycloak/compose.theme.yml up -d
```

Em um realm recém-criado, selecione `gestacolhe` em **Realm settings → Themes → Login theme**. O tema herda os formulários do provedor, incluindo recuperação de senha e autenticação adicional quando habilitadas.

Para trabalhar com dados sintéticos em memória, defina `"demo": true` e escolha um perfil na área **Demonstração**. O acesso institucional continua disponível pelo botão de login. A demonstração é reiniciada ao sair ou recarregar a página.

A unidade e os registros abertos ficam em memória. Recarregar uma rota de atendimento exige nova autenticação e retoma o mesmo atendimento quando a unidade e o perfil são autorizados. As rotas de atendimento contêm apenas os UUIDs da unidade e do atendimento. O frontend guarda o destino interno validado na transação OIDC até o retorno do provedor.

### Histórico pré-natal e SBAR

O histórico pré-natal exige o UUID conhecido da gestação. Uma avaliação só é associada ao histórico quando seu vínculo com a gestação foi registrado na sessão atual. A extensão prevista no backend é listar as gestações autorizadas por paciente e incluir `prenatalCycleId` em `SavedTriage`. Com esse contrato, o portal poderá oferecer seleção por gestação e recuperar o vínculo das avaliações já salvas.

Para edição do SBAR após encerramento, a demonstração segue a política atual da API. Um profissional assistencial da unidade pode editar ou aprovar um rascunho pela versão vigente enquanto o SBAR aguarda aprovação. Uma política de bloqueio por encerramento precisa ser aplicada também pela API.

## Verificação

```sh
npm run build
npm test -- --watch=false --browsers=ChromeHeadless
```

O build fica em `dist/gestacolhe-portal`. Para validar concorrência e isolamento com dados sintéticos de ponta a ponta, use duas sessões institucionais de teste ligadas ao backend.

## Teleatendimento

Ao entrar em uma unidade com teleatendimento autorizado, o médico é direcionado para a fila de vídeo. Se tiver acesso a várias unidades, escolha a unidade antes de abrir a fila. Selecione uma paciente pelo nome e pela data de nascimento, depois clique em **Atender por vídeo** para reservar a consulta escolhida e abrir a sala. Depois, o vídeo da paciente fica à esquerda e o registro clínico à direita. Em telas estreitas, o vídeo aparece acima do registro. **Sair do vídeo** desconecta apenas a sessão atual. **Encerrar sala** fecha a videochamada das duas pessoas e mantém o registro clínico disponível.

A paciente usa **Entrar como paciente** e entra na fila da unidade. Na tela **Pacientes**, a administração pode selecionar um cadastro e usar **Vincular conta para teleatendimento** com o identificador `sub` verificado. Configure o profissional com CRM e vínculo ativo, e as credenciais da Twilio Video no backend, conforme o guia `docs/telecare.md` do Gestacolhe. As duas contas precisam entrar na sala separadamente. Use HTTPS fora de localhost.
