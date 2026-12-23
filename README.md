# 슈퍼스타 사꽃 연타 투표

사랑이꽃피는교회 연말 페스티벌 "슈퍼스타 사꽃"에서 참가자 순위를 정하는 연타 투표 웹 앱입니다.
관객은 휴대폰에서 가운데 초록 버튼을 연타하고, 관리자는 공연마다 투표를 켜고 끄며, 마지막에 결과를 전체 공개합니다.

- 관객 화면: `/`
- 관리자 화면: `/admin`

## 동작 방식

| 상황 | 관객 화면 | 관리자 화면 |
| --- | --- | --- |
| 대기 | 회색 잠긴 버튼 | 참가자 편집, 무대 참가자 선택 |
| 투표 중 | 초록 버튼, 지금 무대 이름 | 경과 시간, 이번 무대 터치, 누적 터치와 순위 |
| 전체 공개 | 시상대와 전체 순위, 터치 수 | 공개 취소 가능 |

- 관객은 공개 전까지 어떤 숫자도 볼 수 없습니다. 숫자는 관리자 로그인으로만 읽을 수 있게 데이터베이스 권한(RLS)으로 막혀 있습니다.
- 투표 중에는 참가자를 바꾸거나 결과를 공개할 수 없고, 공개 중에는 투표를 시작할 수 없습니다.
- 같은 참가자를 여러 번 켜고 끄면 터치가 계속 더해집니다. 터치 수가 같으면 같은 순위입니다.

### 연타 남용 대응

- 휴대폰은 터치를 0.6초마다 모아서 한 번에 보냅니다.
- 서버 함수 `submit_taps` 는 한 번에 최대 40회, 휴대폰마다 초당 최대 25회까지만 인정합니다. 사람이 손가락으로 낼 수 있는 속도보다 넉넉하지만, 매크로나 스크립트로 수천 번을 보내는 것은 막습니다.
- 휴대폰 구분은 브라우저에 저장한 무작위 ID 로 합니다. 마음먹고 ID 를 바꿔 가며 보내는 사람까지 막지는 못하므로, 교회 행사 수준의 보호라고 생각해 주세요.

## 1. Supabase 준비

1. [Supabase](https://supabase.com) 에서 새 프로젝트를 만듭니다. 지역은 Northeast Asia (Seoul) 를 권장합니다.
2. 왼쪽 메뉴 **SQL Editor** 에서 `supabase/schema.sql` 파일 내용을 전부 붙여 넣고 **Run** 합니다. 여러 번 실행해도 괜찮습니다.
3. **Authentication > Users > Add user > Create new user** 에서 관리자 이메일과 비밀번호를 만듭니다. **Auto Confirm User** 를 켜 두세요.
4. 다시 **SQL Editor** 에서 아래 문장을 실행해 그 계정을 관리자로 지정합니다. 이메일만 바꾸면 됩니다.

   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = '관리자이메일@example.com'
   on conflict do nothing;
   ```

5. **Project Settings > API** (또는 **API Keys**) 에서 Project URL 과 anon(public) 키 또는 publishable 키를 복사해 둡니다. service_role 키나 secret 키는 쓰지 않습니다.

## 2. Vercel 배포

1. [Vercel](https://vercel.com) 에서 **Add New > Project** 를 누르고 GitHub 저장소 `maxinhim/festivalbutton` 을 가져옵니다.
2. Framework 는 Next.js 로 자동 선택됩니다. **Environment Variables** 에 두 값을 넣습니다.
   - `NEXT_PUBLIC_SUPABASE_URL` : Supabase Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` : anon 또는 publishable 키
3. **Deploy** 를 누릅니다. 환경 변수를 나중에 바꿨다면 **Redeploy** 해야 반영됩니다.
4. 배포 주소의 `/admin` 에서 관리자 로그인 후 참가자를 추가합니다.

## 3. 내 PC 에서 실행해 보기 (Windows PowerShell)

Node.js 20 이상이 필요합니다.

```powershell
git clone https://github.com/maxinhim/festivalbutton.git
cd festivalbutton
npm install
Copy-Item .env.example .env.local
notepad .env.local   # Supabase URL 과 키를 넣고 저장
npm run dev
```

브라우저에서 `http://localhost:3000` (관객) 과 `http://localhost:3000/admin` (관리자) 를 엽니다.

## 4. 행사 당일 순서

1. 공연 전에 관리자 화면에서 참가자 이름을 정리하고, **모든 기록 초기화** 로 연습 기록을 지웁니다.
2. 관객 주소를 화면에 띄우거나 QR 코드로 나눠 줍니다.
3. 공연이 시작되면 참가자를 고르고 **투표 시작**, 공연이 끝나면 **투표 중단**.
4. 모든 공연이 끝나면 **전체 공개** 를 누릅니다.

## 파일 구성

- `app/page.js` : 관객 화면
- `app/admin/page.js` : 관리자 화면
- `supabase/schema.sql` : 표, 권한, 서버 함수
- `lib/` , `components/` : 공용 코드
