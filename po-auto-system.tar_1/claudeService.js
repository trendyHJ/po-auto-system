'use strict';
require('dotenv').config();
const Anthropic = require('@anthropic-ai/sdk');

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const SYSTEM_PROMPT = `당신은 발주서/수주서 데이터 추출 전문가입니다.
주어진 이메일 내용(본문 + 첨부파일)에서 발주/수주 정보를 정확히 추출하세요.
반드시 순수 JSON만 반환하고, 마크다운 코드블록이나 설명 텍스트는 절대 포함하지 마세요.`;

const USER_PROMPT = `다음 발주서/수주서 이메일에서 정보를 추출하여 아래 JSON 형식으로만 반환하세요:

{
  "po_number": "발주번호/수주번호 (없으면 null)",
  "supplier": "공급업체명 (없으면 null)",
  "buyer": "구매업체/발주처명 (없으면 null)",
  "order_date": "주문일자 YYYY-MM-DD (없으면 null)",
  "delivery_date": "납기일 YYYY-MM-DD (없으면 null)",
  "items": [
    {
      "name": "품목명",
      "spec": "규격/사양 (없으면 null)",
      "quantity": 수량(숫자),
      "unit": "단위",
      "unit_price": 단가(숫자, 없으면 null),
      "amount": 금액(숫자, 없으면 null)
    }
  ],
  "subtotal": 소계(숫자, 없으면 null),
  "tax": 세금(숫자, 없으면 null),
  "total": 총액(숫자, 없으면 null),
  "currency": "통화코드 KRW/USD/JPY 등 (기본 KRW)",
  "notes": "특이사항이나 배송조건 (없으면 null)"
}

규칙:
- 금액은 쉼표 없는 순수 숫자 (예: 1500000)
- 없는 필드는 null
- items 배열이 비어 있어도 [] 반환
- JSON 외 텍스트 절대 금지

이메일 내용:
`;

// Extract text from PDF buffer using pdf-parse
async function extractPdfText(buffer) {
  try {
    const pdfParse = require('pdf-parse');
    const data = await pdfParse(buffer);
    return data.text.substring(0, 8000); // limit tokens
  } catch (e) {
    console.warn('PDF parse error:', e.message);
    return null;
  }
}

// Extract text from Excel/CSV buffer
function extractExcelText(buffer, filename) {
  try {
    const XLSX = require('xlsx');
    const wb = XLSX.read(buffer, { type: 'buffer' });
    let text = '';
    for (const sheetName of wb.SheetNames.slice(0, 3)) {
      const ws = wb.Sheets[sheetName];
      text += `[시트: ${sheetName}]\n`;
      text += XLSX.utils.sheet_to_csv(ws);
      text += '\n';
    }
    return text.substring(0, 8000);
  } catch (e) {
    console.warn('Excel parse error:', e.message);
    return null;
  }
}

async function extractOrderData({ emailText, attachments = [] }) {
  const contentBlocks = [];

  // Build text content
  let textContent = USER_PROMPT + (emailText || '');

  // Process attachments
  for (const att of attachments) {
    const buffer = Buffer.from(att.content || '', 'base64');
    const name = (att.name || '').toLowerCase();
    const type = (att.contentType || '').toLowerCase();

    if (type.includes('pdf') || name.endsWith('.pdf')) {
      const pdfText = await extractPdfText(buffer);
      if (pdfText) {
        textContent += `\n\n[첨부파일: ${att.name}]\n${pdfText}`;
      } else {
        // Send as image if text extraction fails
        contentBlocks.push({
          type: 'document',
          source: { type: 'base64', media_type: 'application/pdf', data: att.content },
        });
      }
    } else if (name.match(/\.(xlsx|xls|csv)$/) || type.includes('spreadsheet') || type.includes('csv')) {
      const excelText = extractExcelText(buffer, att.name);
      if (excelText) textContent += `\n\n[첨부파일: ${att.name}]\n${excelText}`;
    } else if (type.startsWith('image/') || name.match(/\.(jpg|jpeg|png|gif|webp)$/)) {
      // Add image for vision
      const mediaType = type.startsWith('image/') ? type : 'image/jpeg';
      contentBlocks.push({
        type: 'image',
        source: { type: 'base64', media_type: mediaType, data: att.content },
      });
    }
  }

  // Text block must come first if there are other blocks
  const messages = contentBlocks.length > 0
    ? [{ type: 'text', text: textContent }, ...contentBlocks]
    : [{ type: 'text', text: textContent }];

  const response = await client.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 2000,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: messages }],
  });

  const raw = response.content.find(b => b.type === 'text')?.text || '{}';
  const clean = raw.replace(/```json|```/g, '').trim();

  try {
    return JSON.parse(clean);
  } catch (e) {
    console.error('JSON parse error from Claude:', clean.substring(0, 200));
    return null;
  }
}

module.exports = { extractOrderData };
