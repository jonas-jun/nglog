# 일기장 백업과 복원

## ZIP 열기

관리자로 로그인한 뒤 **백업 → 백업 다운로드**를 누른다. PC의 Chrome 또는 Edge에서 파일을 저장할 위치를 고르고 완료 메시지를 기다린다. ZIP 파일에는 원본 사진의 EXIF와 휴지통에 있는 기록도 들어 있으므로 접근 권한이 제한된 저장소에 보관한다.

ZIP을 풀고 `entries/`의 Markdown을 열면 날짜별로 글을 읽고 첨부 원본을 확인할 수 있다. 편지는 `entries/time-capsules/`에 있다. 아직 열리지 않은 편지는 제목·작성자·개봉일만 보이고, 본문은 `entries.json`에 암호화되어 들어 있다. `entries.json`은 D1을 복원할 때 사용한다. `media/` 안의 `originals/`, `display/`, `posters/`는 R2와 같은 경로를 쓴다.

## 새 Cloudflare 저장소로 복원하기

1. ZIP 무결성을 확인하고 별도 디렉터리에 푼다. ZIP64를 지원하는 `unzip`을 사용한다.

   ```sh
   umask 077
   unzip -t /path/to/nglog-backup-YYYY-MM-DD.zip
   unzip /path/to/nglog-backup-YYYY-MM-DD.zip -d /path/to/nglog-restore
   ```

2. 새 D1과 비공개 R2 버킷을 생성한다. 복원에 사용할 체크아웃의 `wrangler.jsonc`에서 `DB`와 `MEDIA`를 새 저장소에 연결한 뒤 마이그레이션을 적용한다. [D1 마이그레이션](https://developers.cloudflare.com/d1/reference/migrations/) · [R2 CLI 설정](https://developers.cloudflare.com/r2/get-started/cli/)

   ```sh
   npx wrangler d1 migrations apply DB --remote
   ```

3. 잠긴 편지 본문을 복호화한다. `entries.json`이 v2이면 아래 명령으로 `entries.restore.json`을 만든다. 타임캡슐 백업 키 파일(`capsule.env`) 또는 64자리 키를 넣는다. v1 파일이면 그대로 복사된다. 결과 파일에는 잠긴 편지 본문이 평문으로 들어 있으므로 복원 후 지운다.

   ```sh
   restore_dir=/path/to/nglog-restore
   node scripts/decrypt-capsules.mjs "$restore_dir/entries.json" ~/.config/nglog/capsule.env "$restore_dir/entries.restore.json"
   ```

4. 아래 명령으로 `entries.restore.json`의 열을 그대로 SQL로 바꾼다. 이전 파일에 `media.deleted_at`이 없으면 `NULL`을 사용한다.

   ```sh
   python3 - "$restore_dir" <<'PY'
   import json
   import sqlite3
   import sys
   from pathlib import Path

   root = Path(sys.argv[1])
   backup = json.loads((root / 'entries.restore.json').read_text(encoding='utf-8'))
   if backup['format_version'] not in (1, 2):
       raise ValueError('entries.json v1 또는 v2가 필요합니다.')
   if any(capsule.get('content') is None for capsule in backup['time_capsules']):
       raise ValueError('잠긴 편지 본문이 복호화되지 않았습니다. 3단계를 먼저 실행하세요.')

   columns = {
       'entries': 'id recorded_date title content milestone_label author created_at updated_at deleted_at',
       'media': 'id entry_id position kind original_key mime_type bytes width height duration_sec taken_at created_at deleted_at',
       'time_capsules': 'id sender_name title content unlock_date created_at updated_at deleted_at',
       'settings': 'key value',
   }
   sqlite = sqlite3.connect(':memory:')

   def literal(value):
       if isinstance(value, str) and '\x00' in value:
           return f"CAST(X'{value.encode('utf-8').hex()}' AS TEXT)"
       return sqlite.execute('SELECT quote(?)', (value,)).fetchone()[0]

   with (root / 'restore.sql').open('w', encoding='utf-8') as sql:
       for table, names in columns.items():
           fields = names.split()
           for row in backup[table]:
               if table == 'media':
                   row.setdefault('deleted_at', None)
               values = ', '.join(literal(row[field]) for field in fields)
               sql.write(f"INSERT INTO {table} ({', '.join(fields)}) VALUES ({values});\n")
   PY
   ```

5. 새 버킷 전용 R2 쓰기 키로 AWS CLI 프로필을 설정한다. 저장소를 열 때 사용한 R2 S3 엔드포인트와 새 버킷 이름을 아래 명령에 넣는다. `media/` 안의 하위 디렉터리가 버킷 루트에 그대로 올라가야 한다. 첨부가 없는 ZIP이면 이 단계의 업로드를 건너뛴다. [AWS CLI로 R2에 연결](https://developers.cloudflare.com/r2/examples/aws/aws-cli/)

   ```sh
   aws configure --profile nglog-restore
   aws s3 cp "$restore_dir/media/" s3://NEW_BUCKET/ --recursive \
     --profile nglog-restore --endpoint-url https://ACCOUNT_ID.r2.cloudflarestorage.com
   ```

6. 변환과 업로드가 완료되면 빈 D1에 데이터를 넣는다. 기록이 하나도 없는 백업에서 `restore.sql`이 비어 있으면 실행을 건너뛴다.

   ```sh
   npx wrangler d1 execute DB --remote --file "$restore_dir/restore.sql"
   rm "$restore_dir/entries.restore.json" "$restore_dir/restore.sql"
   ```

7. [배포 절차](../plan.md#53-로컬-개발-및-worker-배포)와 [R2 설정](../plan.md#54-r2-직접-업로드-설정)에 따라 인증 시크릿, 새 버킷 키와 CORS를 설정한다. 관리자 로그인과 로그인 없이 보는 화면, 타임라인의 사진과 영상, 휴지통의 기록을 확인한다.

7단계에서 새 Worker에 기존과 **같은** `CAPSULE_BACKUP_KEY`를 설정해야 이후 백업도 같은 키로 잠긴다.

## 타임캡슐 백업 키

잠긴 편지 본문은 Workers 시크릿 `CAPSULE_BACKUP_KEY`로 AES-256-GCM 암호화되어 백업에 들어간다. 브라우저와 ZIP에는 암호문만 있고, 개봉일 전에는 앱 화면에서도 본문을 볼 수 없다.

- 처음 한 번만 만들고 **교체하지 않는다.** 키를 잃으면 그동안 받은 백업 파일에서 잠긴 편지를 복원할 수 없다. 사이트가 살아 있으면 편지는 D1에 그대로 있다.
- 비밀번호 관리자 등 사이트·백업 파일과 다른 곳에 보관한다.
- 키가 설정되지 않은 상태에서 잠긴 편지가 있으면 백업 버튼이 "타임캡슐 백업 키가 설정되지 않아…" 오류를 보여준다.
- 각 암호문에는 `key_id`(키 SHA-256 앞 16자)가 있어 어떤 키로 잠갔는지 확인할 수 있다.

```sh
node scripts/generate-capsule-key.mjs ~/.config/nglog/capsule.env
npx wrangler secret bulk ~/.config/nglog/capsule.env
```

## 앱에서 백업이 실패했을 때

Cloudflare 계정의 데이터베이스 관리 권한으로 D1을 내보내고, R2 읽기 키로 비공개 버킷의 파일을 같은 디렉터리에 보관할 수 있다. 백업할 동안 기록을 수정하거나 첨부를 올리는 작업을 잠시 멈춘다. 이 SQL 파일에는 잠긴 편지 본문도 들어 있으므로 편지를 열기로 한 날까지 접근할 수 없는 곳에 보관한다.

```sh
umask 077
npx wrangler d1 export DB --remote --output /path/to/private-backup/database.sql
aws s3 cp s3://SOURCE_BUCKET/ /path/to/private-backup/media/ --recursive \
  --profile nglog-backup --endpoint-url https://ACCOUNT_ID.r2.cloudflarestorage.com
```

이 백업을 복원할 때는 빈 D1에 `database.sql`을 가져온 뒤 마이그레이션 상태를 확인한다. R2 파일과 Worker 설정은 위와 같은 절차로 복원한다.
