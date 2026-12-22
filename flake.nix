{
  description = "DevForge 開発環境";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";

    # backend Python 環境の Nix build 化（ADR-0021 Phase 1）。
    # uv.lock（正本: backend/pyproject.toml + uv.lock / Phase 0）から
    # Python パッケージ一式を Nix derivation として構成する。
    pyproject-nix = {
      url = "github:pyproject-nix/pyproject.nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    uv2nix = {
      url = "github:pyproject-nix/uv2nix";
      inputs.pyproject-nix.follows = "pyproject-nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    pyproject-build-systems = {
      url = "github:pyproject-nix/build-system-pkgs";
      inputs.pyproject-nix.follows = "pyproject-nix";
      inputs.uv2nix.follows = "uv2nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs = { self, nixpkgs, flake-utils, pyproject-nix, uv2nix, pyproject-build-systems }:
    flake-utils.lib.eachDefaultSystem (system:
      let
        pkgs = nixpkgs.legacyPackages.${system};
        lib = pkgs.lib;

        # WeasyPrint が必要とするネイティブライブラリ
        weasyPrintLibs = with pkgs; [
          pango
          cairo
          glib
          gobject-introspection
          libffi
          gdk-pixbuf
          fontconfig
          freetype
          harfbuzz
        ];

        # --- backend Python 環境（uv2nix / ADR-0021 Phase 1） ---
        # backend/pyproject.toml + uv.lock を読み、依存を Nix build で構成する。
        # backend は virtual project（[tool.uv] package = false）のため、
        # mkVirtualEnv には依存のみが入る（app/ 本体は PYTHONPATH/cwd で解決）。
        workspace = uv2nix.lib.workspace.loadWorkspace { workspaceRoot = ./backend; };
        # wheel 優先: uv.lock に記録された wheel をそのまま使い、sdist ビルドの
        # ツールチェーン差異（Rust / cmake 等）を持ち込まない
        pyprojectOverlay = workspace.mkPyprojectOverlay { sourcePreference = "wheel"; };

        # sdist ビルドが必要なパッケージへの個別対応（ADR-0021 Phase 3）。
        # libsql-experimental は aarch64-linux の wheel が PyPI に無く、maturin（Rust）での
        # sdist ビルドになるため、Rust ツールチェーン等を build 入力へ注入する。
        # 他プラットフォームは wheel が選択されるため注入しない（devshell の閉包を汚さない）。
        # crates.io の取得ネットワークは Dockerfile 側の `nix build --option sandbox false` が
        # 許可する（従来の pip sdist ビルドと同等の妥協。amd64 本番経路は wheel なので純粋）。
        pyprojectOverrides = final: prev:
          lib.optionalAttrs (system == "aarch64-linux") {
            libsql-experimental = prev.libsql-experimental.overrideAttrs (old: {
              nativeBuildInputs =
                (old.nativeBuildInputs or [ ])
                ++ final.resolveBuildSystem { maturin = [ ]; }
                ++ (with pkgs; [ rustc cargo cmake tcl pkg-config cacert ]);
              # nix build 中は HOME が書き込み不可のため、cargo のレジストリキャッシュを
              # ビルド用一時領域へ向ける
              preBuild = ''
                export CARGO_HOME="$TMPDIR/cargo"
              '';
            });
          };

        pythonSet =
          (pkgs.callPackage pyproject-nix.build.packages {
            python = pkgs.python313; # Python 3.13（Dockerfile / requires-python 準拠）
          }).overrideScope (lib.composeManyExtensions [
            pyproject-build-systems.overlays.default
            pyprojectOverlay
            pyprojectOverrides
          ]);
        # 全依存入りの virtualenv（devshell の python / pytest / ruff / alembic の実体）
        backendEnv = pythonSet.mkVirtualEnv "devforge-backend-env" workspace.deps.default;

        # --- 本番イメージ用ランタイム環境（ADR-0021 Phase 3） ---
        # backend/Dockerfile の builder stage が `nix build .#backend-runtime` で参照する。
        # devshell と同じ backendEnv + WeasyPrint ネイティブライブラリを 1 つの環境に束ね、
        # イメージ側は PATH=/runtime/bin と LD_LIBRARY_PATH=/runtime/lib を張るだけにする。
        # curl は旧イメージ（apt install curl）とのパリティ維持（デバッグ・疎通確認用）。
        # cacert は libsql ドライバ（rustls）が要求する CA 証明書ストア。イメージ側は
        # SSL_CERT_FILE=/runtime/etc/ssl/certs/ca-bundle.crt で参照する
        # （debian:12-slim は ca-certificates 非同梱のため必須）。
        # weasyPrintLibs は lib.getLib で lib output を明示する（glib 等は default output が
        # bin のため、そのまま渡すと libgobject-2.0.so 等が /runtime/lib に入らない。
        # devshell の makeLibraryPath と同じ解決）。
        backendRuntime = pkgs.buildEnv {
          name = "devforge-backend-runtime";
          paths = [ backendEnv pkgs.curl pkgs.cacert ] ++ (map lib.getLib weasyPrintLibs);
        };

        # --- ローカル Docker 実行環境（ADR-0028 / macOS のみ） ---
        # Docker Desktop に依存せず、Colima の VM 上の dockerd を使う。
        # devshell の `docker` はこのラッパーで、VM が停止していれば起動してから本物の
        # docker CLI（compose / buildx 同梱）へ引き渡す。cd（direnv）や `nix develop` だけでは
        # VM を起動しないため、lint / test しか使わない間はメモリを消費しない。
        # COLIMA_HOME / DOCKER_HOST / DOCKER_CONFIG は shellHook が設定する。
        dockerOnDemand = pkgs.writeShellApplication {
          name = "docker";
          text = ''
            docker=${pkgs.docker-client}/bin/docker

            # VM が不要な呼び出しと、利用者が接続先を明示的に変えた場合は素通しする。
            # 接続先はサブコマンドより前のグローバルオプションだけを見る
            # （`docker run ... sh -c` の -c を --context と取り違えないため）。
            # DOCKER_CONTEXT は DOCKER_HOST が優先されて効かないため、判定に含めない
            [ $# -gt 0 ] || exec "$docker"
            skip_value=
            for arg in "$@"; do
              if [ -n "$skip_value" ]; then
                skip_value=
                continue
              fi
              case "$arg" in
                -H* | --host | --host=* | -c* | --context | --context=*) exec "$docker" "$@" ;;
                -v | --version | --help | help | completion) exec "$docker" "$@" ;;
                -l | --log-level | --config | --tlscacert | --tlscert | --tlskey) skip_value=1 ;;
                -*) ;;
                *) break ;;
              esac
            done
            if [ "''${DOCKER_HOST:-}" != "unix://$COLIMA_HOME/default/docker.sock" ]; then
              exec "$docker" "$@"
            fi

            # 再起動後などに古いソケットが残るため、ファイルの有無ではなく応答で判定する
            if ! "$docker" version --format '{{.Server.Version}}' >/dev/null 2>&1; then
              echo "Docker 実行環境（Colima）を起動します。初回は VM イメージの取得に数分かかります" >&2
              # COLIMA_HOME が存在しないと Colima は黙って ~/.colima に切り替わり、
              # 他プロジェクトの VM を操作してしまうため、必ず先に作る
              mkdir -p "$COLIMA_HOME"
              # - flock: 並行実行時の二重起動を防ぐ（-o: 常駐する VM プロセスにロックを継がせない）
              # - env -u: devshell の WeasyPrint 用ライブラリパスを VM プロセスに持ち込まない
              # - PATH: Colima は起動処理の中で docker を呼ぶ。このラッパーが再帰的に呼ばれると
              #   自分のロックを待って固まるため、本物の CLI を先に見せる
              # - --activate / --ssh-config=false: グローバルな docker context と ~/.ssh/config を変更しない
              # - --mount none: compose は bind mount を使わないため、ホームディレクトリを VM に
              #   共有しない（既定はホーム全体を書き込み可で共有）。bind mount が要るようになったら見直す
              ${pkgs.flock}/bin/flock -o "$COLIMA_HOME/start.lock" \
                env -u LD_LIBRARY_PATH -u DYLD_LIBRARY_PATH -u DYLD_FALLBACK_LIBRARY_PATH \
                PATH="${pkgs.docker-client}/bin:$PATH" \
                ${pkgs.colima}/bin/colima start \
                  --runtime docker --vm-type vz --cpus 4 --memory 4 \
                  --mount none --mount-inotify=false \
                  --activate=false --ssh-config=false >&2
            fi

            exec "$docker" "$@"
          '';
        };
      in
      {
        # 本番イメージ（backend/Dockerfile）から nix build で参照する出力（ADR-0021 Phase 3）
        packages = {
          backend-env = backendEnv;
          backend-runtime = backendRuntime;
        };

        devShells.default = pkgs.mkShell {
          packages = [
            # --- Python (Backend) ---
            # uv2nix で build した全依存入り virtualenv（.venv 廃止 / ADR-0021 Phase 1）。
            # python / pytest / ruff / alembic / uvicorn 等はここから PATH に載る
            backendEnv
          ] ++ (with pkgs; [
            uv                 # uv.lock の更新（uv lock）専用。依存導入には使わない

            # --- Node.js (Frontend) ---
            nodejs_22          # Node.js 22 LTS（npm 同梱）

            # --- WeasyPrint ネイティブ依存 ---
            pango
            cairo
            glib
            gobject-introspection
            libffi
            fontconfig
            freetype
            harfbuzz
            gdk-pixbuf

            # --- ミドルウェア ---
            turso-cli          # Turso (libSQL) CLI（ローカル開発用）
            stripe-cli         # Stripe CLI（Webhook 転送 / ローカル決済確認用）

            # --- IaC ---
            opentofu           # OpenTofu CLI（Terraform 互換 / インフラ管理）

            # --- 共通ツール ---
            git
            gh                 # GitHub CLI
            curl
            gnumake
          ])
          # --- Docker 実行環境（ADR-0028） ---
          # Linux はホストの Docker Engine を使うため含めない
          ++ lib.optionals pkgs.stdenv.isDarwin [
            dockerOnDemand
            pkgs.colima      # VM の停止・状態確認用（起動は docker ラッパーが行う）
          ];

          # WeasyPrint が共有ライブラリを発見できるよう動的リンカーのパスを設定
          # macOS の dyld は LD_LIBRARY_PATH を無視するため DYLD_* も設定する
          shellHook = ''
            export LD_LIBRARY_PATH="${pkgs.lib.makeLibraryPath weasyPrintLibs}:$LD_LIBRARY_PATH"
            export DYLD_LIBRARY_PATH="${pkgs.lib.makeLibraryPath weasyPrintLibs}:''${DYLD_LIBRARY_PATH:-}"
            export DYLD_FALLBACK_LIBRARY_PATH="${pkgs.lib.makeLibraryPath weasyPrintLibs}:''${DYLD_FALLBACK_LIBRARY_PATH:-}"

            ${lib.optionalString pkgs.stdenv.isDarwin ''
              # Docker 実行環境（ADR-0028）。Docker Desktop（~/.docker）や他プロジェクトの
              # Colima（~/.colima）と混ざらないよう、VM・ソケット・CLI 設定を専用の場所に置く
              export COLIMA_HOME="$HOME/.colima-devforge"
              export DOCKER_HOST="unix://$COLIMA_HOME/default/docker.sock"
              export DOCKER_CONFIG="$COLIMA_HOME/docker-config"
              mkdir -p "$COLIMA_HOME"
              unset COLIMA_PROFILE LIMA_HOME DOCKER_CONTEXT
            ''}
            echo ""
            echo "DevForge 開発環境"
            echo "  Python : $(python3 --version) (nix build: devforge-backend-env)"
            echo "  Node   : $(node --version)"
            echo "  npm    : $(npm --version)"
            echo "  uv     : $(uv --version)"
            echo "  tofu   : $(tofu --version | head -1)"
            echo "  Turso  : $(turso --version 2>/dev/null | head -1)"
            echo "  Stripe : $(stripe version 2>/dev/null | head -1)"
            echo "  gh     : $(gh --version | head -1)"
            ${lib.optionalString pkgs.stdenv.isDarwin ''
              echo "  Docker : $(docker --version) (Colima / 初回の docker 実行時に自動起動)"
            ''}
            echo ""
            echo "セットアップ: make setup"
            echo ""
          '';
        };
      }
    );
}
