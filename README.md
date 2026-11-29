# yellowbear.blog

공개 글은 정적 HTML로 제공하고, `/admin`에서 Markdown 원본을 GitHub에 저장합니다. Workers Builds가 원본의 변경을 감지해 같은 Worker에 새 HTML을 배포합니다.

## 로컬 개발

Node.js 24에서 `npm ci`로 설치합니다.

- `npm run dev`는 예시 글로 정적 사이트를 빌드하고 Wrangler를 로컬에서 실행합니다.
- `npm test`는 Markdown 렌더링과 관리자 인증, 글 저장 및 수정 충돌을 검증합니다. GitHub 응답은 테스트에서 대체합니다.
- `npm run deploy:check`는 운영 리소스를 변경하지 않고 Worker와 정적 파일을 패키징합니다.

Cloudflare Access 설정이 없는 로컬 서버에서 관리자 경로는 503으로 응답합니다. 실제 로그인은 Cloudflare Access에서 확인합니다.

## 운영 주소

https://blog.yellowbear.win 에서 Worker의 정적 페이지를 제공합니다. 운영 빌드는 예시 글을 제외하고, 로컬 개발 서버에서는 예시 글을 볼 수 있습니다.

## 운영 연결

1. 블로그 전용 GitHub 저장소에 이 프로젝트를 둡니다. 예시 글은 `posts/`에서 확인할 수 있습니다. 공개할 글과 경력 자료를 반영한 후 배포합니다.
2. `yellowbear-blog` Worker를 `jykim632/journal`의 `main` 브랜치와 연결합니다. 저장소 루트에 이 폴더를 둘 경우 빌드 명령은 `npm run build`이고 배포 명령은 `npx wrangler deploy`입니다. 하위 폴더로 연결할 경우 Workers Builds의 루트 디렉터리와 `GITHUB_POSTS_DIR`을 같은 위치에 맞춥니다.
3. 같은 Worker 호스트의 `/admin`과 그 하위 경로를 **하나의 Cloudflare Access Self-hosted 애플리케이션**에 등록합니다. Allow 정책에는 운영자 이메일 주소 하나를 포함합니다. 로그인 방식으로 이메일 일회용 PIN을 사용할 수 있습니다.
4. 아래 런타임 변수와 비밀값을 Worker의 **Variables and Secrets**에 등록합니다.

| 이름 | 값 |
| --- | --- |
| `ACCESS_TEAM` | Cloudflare Access 팀 도메인의 첫 부분 |
| `ACCESS_AUD` | 위 Access 애플리케이션의 Application Audience |
| `OWNER_EMAIL` | Access 정책과 동일한 운영자 이메일 |
| `GITHUB_REPO` | `jykim632/journal`, Wrangler 설정에 포함 |
| `GITHUB_BRANCH` | Workers Builds의 운영 브랜치, 기본값 `main` |
| `GITHUB_POSTS_DIR` | 저장소 기준 글 경로, 기본값 `posts` |
| `GITHUB_TOKEN` | 해당 저장소로 범위를 제한한 GitHub fine-grained 토큰. Contents 읽기·쓰기 권한으로 Worker secret에 등록합니다. |

운영 확인에는 공개 페이지 조회, 관리자 로그인, 로그아웃 및 다른 계정 차단, 글 발행, 글 수정, 기존 링크 확인이 포함됩니다.

## 글 올리기

`/admin`에서 Markdown 파일을 선택한 뒤 제목, 카테고리, 날짜를 입력합니다. 같은 파일 이름으로 발행하면 기존 글을 수정합니다. 공개된 글 링크는 해당 원본으로 생성된 정적 페이지가 운영 사이트에 반영된 뒤 표시합니다. 공개 확인 시간이 길어지면 관리자 화면에서 다시 확인하거나 Workers Builds에서 해당 빌드 로그를 열 수 있습니다.

GitHub에서 원본을 직접 편집할 경우 `posts/`의 파일명은 글 주소로 사용되고, 첫 줄과 세 번째 줄의 `---` 사이에 제목, 카테고리, 날짜를 한 줄짜리 JSON으로 기록합니다.

```md
---
{"title":"첫 출근","category":"생활","date":"2026-11-29"}
---

여기에 본문을 씁니다.
```
