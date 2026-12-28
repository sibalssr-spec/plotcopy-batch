# PlotCopy Batch — GitHub Pages 배포판

원본: [zetdal/plotcopy](https://github.com/zetdal/plotcopy). 요청자는 원작자의 허락을 받았다고 밝혔습니다. 별도의 공개 라이선스는 확인되지 않았습니다.

## 배포
1. GitHub에서 새 공개 저장소 `plotcopy-batch`를 만듭니다.
2. ZIP을 풀고 `index.html`, `run.js`, `.nojekyll`, `README.md`를 저장소 루트에 업로드합니다.
3. Settings → Pages → Deploy from a branch → main → /(root) → Save.
4. Pages에 표시된 주소를 열고 '코드 복사'를 누릅니다.
5. 크롬에 북마크를 만들고 URL을 복사한 코드로 바꿉니다. 제타 사이트에서만 실행합니다.

GitHub 계정, 저장소, 공개 Pages 주소는 사용자가 결정합니다. 배포는 수행되지 않았습니다.
실제 제타 서버 및 모바일 북마클릿은 미검증 상태입니다.

## 안전
북마클릿은 SRI(SHA-384)로 run.js의 정확한 해시를 고정합니다. 파일을 변경하면 인덱스의 integrity 값을 새로 계산하고 북마클릿을 재설치해야 합니다. GitHub Pages는 공개 정적 파일만 호스팅하며 플롯 데이터나 인증 정보를 받지 않도록 구성되었습니다. 실제 서비스 요청은 run.js가 제타 웹사이트에서 수행합니다. 제타 API 인증 헤더의 제한적 접근은 유지됩니다.
