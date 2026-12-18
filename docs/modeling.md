# Great Wall Poer

Просмотрщик читает готовый [Poer.glb](../public/Poer.glb). Для просмотра достаточно установить зависимости Node.js и запустить сайт. Для изменения модели доступны [исходник glTF и текстуры](../assets/vehicles/poer/source/), [сборщик](../tools/poer/) и [студийная сцена Blender](../assets/vehicles/poer/Poer.blend).

Сборщик пишет в `.cache/poer/`. Файлы в `assets/` и `public/` при пересборке остаются прежними. Изменения, сделанные вручную в Blender, сохраняйте отдельной сценой. Чтобы повторить их в GLB через сборщик, внесите правки в исходную геометрию или соответствующий скрипт.

## Сборка модели

Из корня проекта в macOS или Linux используйте Node.js 24, Python 3.12 и компилятор C++17. На macOS подойдут Command Line Tools, на Linux — GCC или Clang. Переменная `CXX` задаёт путь к компилятору. Отдельное окружение Python нужно только для генерации и работы с исходными изображениями.

```sh
npm ci
python3.12 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r tools/poer/requirements.txt
npm run poer:build
npm run poer:validate -- .cache/poer/Poer.glb
npm run test:poer -- .cache/poer/Poer.glb
```

Команды `npm run poer:validate` и `npm run test:poer` без пути проверяют модель в `public/`. Эталон содержит 79 074 треугольника, 11 клипов и 50 кадров предупреждения. Бюджет составляет 80 000 треугольников. После намеренного изменения топологии сверьте пары кадров и только затем обновляйте контрольное число в [проверке Three.js](../tests/verify.mjs) и [проверке Blender](../tests/check_blend.py).

Эталон для этой редакции имеет SHA-256 `267f606317f32b4f18adc8a5d420101911b93e0b28b82c9e206b9464830c8851`. Двоичное совпадение проверено на macOS. При смене системы вид мелких надписей на лебёдке, шинах и инструменте зависит от доступных шрифтов Arial, DejaVu Sans и резервного шрифта Pillow. Смена компилятора или библиотек также может повлиять на хеш.

```sh
(cd assets/vehicles/poer/source && shasum -a 256 -c SHA256SUMS)
shasum -a 256 public/Poer.glb .cache/poer/Poer.glb
```

## Где править модель

| Задача | Файлы в `tools/poer/` |
| --- | --- |
| Загрузка геометрии, локальные оси и запись GLB | `api.py`, `build.py` |
| Сетка кузова, фары, лебёдка | `topology.py`, `front.py` |
| Ливрея, шероховатость, касательные, затенение | `paint.mjs`, `mikk.mjs`, `ao.py`, `ao_bvh.cpp` |
| Салон, колёса, створки, выдвижной лоток и его содержимое | `cabin.py`, `wheels.py`, `cargo.py`, `equipment.py` |

Номера граней и примитивов привязаны к текущей редакции Pickup.gltf. Перед заменой донора проверьте соответствие этих диапазонов. В GLB приняты метры, вверх по Y, движение вдоль −Z. За порядок работы клипов и их обратный ход в интерфейсе отвечает [rig.js](../src/vehicles/poer/rig.js). Поворот колёс проверяется отдельно от вращения и положения суппортов.

## Blender

Проверено в Blender 5.2 LTS. Автопоиск использует `PATH` и типовые каталоги. Для другой установки укажите путь к исполняемому файлу в `BLENDER_EXE`. Команды работают в отдельном фоновом процессе. В файле сохранены студийный свет, 21 упакованное изображение и демонстрация на 500 кадров при 25 кадрах в секунду.

```sh
npm run poer:check-blend
npm run poer:blend -- --glb .cache/poer/Poer.glb
npm run poer:check-blend -- --blend .cache/poer/Poer.blend --glb .cache/poer/Poer.glb
```

Первая команда сопоставляет сохранённую сцену с `public/Poer.glb`. Вторая создаёт временную сцену по выбранному GLB. Третья заново открывает её, проверяет связь с исходным GLB по хешу, упаковку, геометрию, механизмы и цикл табло. Команда `npm run poer:blend` без аргументов строит временную сцену по текущей веб-модели.

## Референсы и контрольные ракурсы

Для обычной пересборки хватает готового атласа `source/cabin/controls.png` внутри каталога Poer. Исходные панорамы остаются у владельца. Чтобы заново разложить их на прямолинейные виды, задайте в `PHOTO_ARCHIVE` путь к исходному ZIP с изображениями `из фотошопа/pickup.jpg` и `исходники/Пикап_салон_3.jpg`. Результат и новый атлас останутся в `.cache/poer/cabin/`.

```sh
python3 -m pip install -r tools/poer/requirements-references.txt
python3 tools/poer/cabin.py "$PHOTO_ARCHIVE"
python3 tools/poer/reference_calibration.py --demo --out .cache/poer/demo.json
```

Для калибровки реальной перспективной камеры передайте `--input camera.json` вместо `--demo`. Пример полей дан в разделе `input` файла demo.json. Нужны разрешение `image_size_px`, матрица камеры `camera_matrix`, коэффициенты искажений `distortion` и ориентиры `points` с именем `name`, координатами `xyz_m` и `xy_px`. Для независимой проверки отметьте отдельные точки `holdout: true`.

Для сравнения силуэтов подготовьте две одноканальные маски или два PNG с альфа-каналом при одной камере и одинаковом разрешении. Команда сохранит наложение, долю перекрытия и расстояния между контурами.

```sh
python3 tools/poer/compare_silhouette.py --reference ref.png --model model.png --out .cache/poer/masks
```

## Проверки сайта и локальные навыки

Сайт показывает версию из `public/`. После принятия новой модели перенесите в него проверенный GLB и сохраните соответствующую сцену в `assets/vehicles/poer/`. Выполните `npm run build`, запустите `npm run preview`, затем в другом терминале выполните `npm run test:viewer` и `npm run test:route`. Для измерений `npm run benchmark` самостоятельно запускает сервер для dist. В браузерных проверках используется Chrome.

В [.agents/skills](../.agents/skills/) находятся шесть проектных навыков и 13 модулей [Blender Agent Skills 2.0.0](https://github.com/EL4CTEO/blender-skills/tree/4f39969074a7f2dd922f90c2b055eba7bbc80e61), © 2026 EL4CTEO, [MIT](../tools/blender-skills/LICENSE). У модулей Blender адаптированы команды в инструкциях и список установленных инструментов. Контрольные суммы исходных скриптов, справки, метаданных и лицензии сохранены в [vendor.sha256](../tools/blender-skills/vendor.sha256).

```sh
python3 -B tools/blender-skills/check.py
python3 -B tools/blender-skills/check.py --smoke
```

Первая команда проверяет каталог, ссылки, контрольные суммы и обнаружение инструментов. Вторая дополнительно экспортирует и повторно импортирует контрольный куб в Blender и проверяет срабатывание ограничения числа треугольников.
