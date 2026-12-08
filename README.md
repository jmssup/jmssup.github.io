# ssup — 정명섭의 기록

[ssup 블로그](https://jmssup.github.io)는 Jekyll로 만든 터미널형 블로그입니다. `ls`와 `tree`로 글을 둘러보고, `open`으로 본문을 읽거나 `grep`으로 검색할 수 있습니다.

## Obsidian에서 글 발행하기

`~/Vault/Knowledge/40 Blog`에 Markdown 파일을 추가하거나 수정합니다. 발행을 취소하려면 그 폴더에서 파일을 빼면 됩니다. 기존 분류 폴더에 넣으면 사이트에서도 해당 분류에 표시되며, 분류가 없는 글은 터미널의 최상위 목록에 표시됩니다.

```sh
cd ~/jmssup.github.io
npm run sync:blog
```

이 명령은 Vault에서 현재 공개 글과 참조된 첨부를 내보냅니다. 변경이 있으면 GitHub `main`에 커밋과 푸시를 실행하고, GitHub Actions가 사이트를 다시 빌드해 GitHub Pages에 배포합니다. 최초에는 이 연동 코드가 GitHub `main`에 들어 있어야 합니다. 로컬 저장소에는 Node.js, `npm ci`로 설치한 의존성, Git 작성자 설정과 `origin/main`에 푸시할 권한이 필요합니다.

- 새 글은 일반 Markdown 파일로 작성할 수 있습니다. `status`를 쓰는 경우 `complete`인 글이 발행됩니다. `created`에 날짜를 지정할 수 있고, 비워 두면 파일 생성일을 사용합니다.
- 글 제목은 공개 노트 본문의 첫 `# 제목`을 우선합니다. 예를 들어 `40 Blog/CS/System/OS 개요.md`의 첫 제목을 `# OS 개요`로 바꾸면 동기화 후 목록과 검색에도 반영됩니다. 공개 노트에 첫 H1이 없는 기존 Tistory 글은 이전 제목을 유지합니다. 파일명만 바꾸거나 불러오는 원문의 제목만 바꾸면 기존 Tistory 제목은 유지됩니다. 기존 글의 발행일과 주소는 유지됩니다.
- 다른 Vault 노트의 본문은 `![[원문]]`, `![[원문#절 제목]]`, `![[원문#^블록ID]]`로 가져올 수 있습니다. 기존의 양방향 `publish` 링크도 지원합니다. `90 Attachments`와 `40 Blog`에서는 공개 글이 참조한 첨부를 함께 내보냅니다.
- 기존 홈, 소개와 분류 목차는 Jekyll에서 제공합니다. Vault의 홈·소개·목차 노트는 글 목록의 게시물에 포함되지 않습니다.

## 로컬 확인

```sh
npm ci
bundle install
npm run sync:blog -- --local
npm run build
npm run check
npm run dev
```

`--local`을 붙이면 현재 체크아웃의 `src/_posts/`와 `src/assets/tistory/`에 생성합니다. 미리보기는 `http://127.0.0.1:8080/`입니다. 다른 Vault를 쓰는 경우 명령 끝에 Vault 경로를 넘길 수 있습니다.

사이트는 저장소의 **Settings → Pages → Source**에서 **GitHub Actions**를 사용합니다. [배포 워크플로](.github/workflows/pages.yml) · [티스토리 이전 기록](migration/README.md)
