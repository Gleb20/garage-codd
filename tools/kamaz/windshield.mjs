import sharp from 'sharp'

// Прописные буквы с фото 45. Контуры в единицах высоты 14, без зависимости
// от системного шрифта. Ширина учитывает внешние наклонные штрихи.
const letters = {
  Д: [17, 'M0 11H1Q3 10 3 0H15V11H17V17H14V14H3V17H0ZM5 11H11.5V3H6.3Q6.3 8 5 11Z'],
  О: [16, 'M8 0C18.6 0 18.6 14 8 14S-2.6 0 8 0ZM8 3C2.4 3 2.4 11 8 11S13.6 3 8 3Z'],
  Р: [14, 'M0 0H8Q14 0 14 5T8 10H3.6V14H0ZM3.6 3V7H8Q10.4 7 10.4 5T8 3Z'],
  Ж: [
    22,
    'M0 0H4.4L8.4 5.5H9.3V0H12.7V5.5H13.6L17.6 0H22L16.6 6.7L22 14H17.6L13.6 8.5H12.7V14H9.3V8.5H8.4L4.4 14H0L5.4 6.7Z',
  ],
  Н: [14, 'M0 0H3.6V5.4H10.4V0H14V14H10.4V8.6H3.6V14H0Z'],
  Ы: [19, 'M0 0H3.6V4H8Q14 4 14 9T8 14H0ZM3.6 7V11H8Q10.4 11 10.4 9T8 7ZM15.4 0H19V14H15.4Z'],
  Й: [
    14,
    'M0 0H3.5V8.5L10.6 0H14V14H10.5V5.5L3.4 14H0ZM3 -4H5.5Q7 -2 8.5 -4H11Q10.8 -.8 7 -.8T3 -4Z',
  ],
  П: [14, 'M0 0H14V14H10.4V3.1H3.6V14H0Z'],
  А: [16, 'M0 14L6 0H10L16 14H12L10.9 11.2H5.1L4 14ZM6.2 8.4H9.8L8 3.8Z'],
  Т: [14, 'M0 0H14V3.1H8.8V14H5.2V3.1H0Z'],
  У: [15, 'M0 0H4.2L7.9 7L11 0H15L9.2 11Q7.1 15.4 1.8 13.6L2.6 10.8Q5.5 11.8 6 10.1Z'],
  Л: [15, 'M0 11Q3 12 3 0H15V14H11.4V3H6.3Q6.3 15.4 0 14Z'],
  Ь: [14, 'M0 0H3.6V4H8Q14 4 14 9T8 14H0ZM3.6 7V11H8Q10.4 11 10.4 9T8 7Z'],
}

function line(text, x) {
  return Array.from(text, (letter) => {
    const [width, path] = letters[letter]
    const glyph = `<path transform="translate(${x} 23) scale(3.55)" d="${path}"/>`
    x += (width + 2) * 3.55
    return glyph
  }).join('')
}

export async function windshieldTexture() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="96" fill="white" fill-rule="evenodd">
    ${line('ДОРОЖНЫЙ', 28)}${line('ПАТРУЛЬ', 594)}
  </svg>`
  return sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer()
}

// По миллиметру на пиксель во фронтальной проекции. Два острова сохраняют
// разрыв по центру лобового. Плоскость наклейки следует изгибу стекла.
export function windshieldUV(geom) {
  const { position, uv } = geom.attributes
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i)
    uv.setXY(i, ((x > 0 ? 788 : 201) - x * 1000) / 1024, (2630 - position.getY(i) * 1000) / 96)
  }
}
