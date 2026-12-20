// В movie симуляция стоит. Ждём намерение от React и доводим только
// освещение. Обычная сессия проходит весь путь по своим часам.
export async function settleLight(page, night) {
  await page.waitForFunction((night) => inspectPoer.environment.target.night === night, night)
  await page.evaluate(() => inspectPoer.environment.advance?.(8))
  await page.waitForFunction((night) => {
    const { roadScene, environment } = inspectPoer
    return (
      !environment.moving && environment.light.phase === Number(night) && roadScene.night === night
    )
  }, night)
}
