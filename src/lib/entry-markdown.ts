import MarkdownIt from 'markdown-it';

// 본문에서 외부 이미지 요청이 발생하지 않도록 첨부 파일로만 사진을 표시한다.
const markdown = new MarkdownIt({ html: false, breaks: true }).disable('image');

export function renderEntryMarkdown(content: string) {
  return markdown.render(content);
}
