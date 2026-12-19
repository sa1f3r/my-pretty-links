# My Pretty Links

Turn pasted links into preview cards with a cover image, title, description and site icon. Cards take their colors from your theme, so they fit light and dark themes alike.

[Русская версия ниже](#русская-версия)

## Features

- **Paste a link on an empty line** and pick how to show it: card, cover, compact chip, or keep it as a plain link. You can also make it always create a card, or turn this off in settings.
- **Three looks:**
  - **Card**: image on the left, text on the right.
  - **Cover**: a large image on top, for videos and game pages.
  - **Compact**: an inline chip, the same as the one for links inside a sentence. The line stays ordinary text, so you can keep writing before and after it. Right-click a chip and pick **Card** or **Cover** to turn it back into a block.
- **Inline chips**: paste a link in the middle of a sentence and turn it into a small chip that sits in your text.
- **Look picked by site**: YouTube, Vimeo, itch.io and similar sites get a cover.
- **GitHub repositories** show stars and the main language.
- **Copy link button** appears when you hover a card.
- **Card menu** (the "⋯" button or right click): change the look, refresh, copy the link, or turn the card back into a plain link.
- **Move from Link Embed**: one command turns the `embed` blocks of a note into cards.

## Installation

1. Open **Settings → Community plugins** and turn off restricted mode if it's on.
2. Select **Browse**, search for **My Pretty Links** and select **Install**.
3. Select **Enable**.

To install it by hand, download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/sa1f3r/my-pretty-links/releases/latest) into `<your vault>/.obsidian/plugins/my-pretty-links/`, then enable the plugin in **Settings → Community plugins**.

## Usage

1. Copy a link and paste it on an empty line of a note.
2. In the menu that opens, choose **Card**, **Cover** or **Compact**.
3. The plugin loads the page's preview and saves it in the note. Click the card to open the link.

Paste a link in the middle of a line and choose **Inline chip** to get a small chip right in your text. It's stored as a regular Markdown link with a `"pretty"` title, so it stays a normal link anywhere else:

```markdown
Check out [sa1f3r/MyTasks](https://github.com/sa1f3r/MyTasks "pretty") for tasks.
```

Click a chip to open the link, hover it to copy the link, or right-click it to refresh the title, edit it, or turn it back into a plain link.

You can also use these commands from the command palette:

- **Turn the link on this line into a card**
- **Insert card from clipboard link**
- **Convert Link Embed blocks in this note**
- **Turn the link under the cursor into an inline chip**

A card is a plain code block in your note:

````markdown
```prettylink
url: https://github.com/sa1f3r/my-pretty-links
title: sa1f3r/my-pretty-links
description: Turn pasted links into preview cards
image: https://...
layout: cover
```
````

Only `url` is required: the plugin fetches the rest and writes it into the block. Because the data lives in the note, the card stays even if the site goes down, and you can edit it by hand.

## Settings

- **When you paste a link**: ask what to do, always make a card, or do nothing.
- **Inline chips when pasting into text**: whether a link pasted in the middle of a line can become a chip.
- **Default look** and **Pick the look by site**.
- **Show description**, **Show site icon**, **GitHub repository stats**.

## Network use

The plugin goes online only when you paste a link or refresh a card:

- it loads the linked page to read its title, description, image and icon;
- for YouTube links it uses YouTube's oEmbed endpoint (`youtube.com/oembed`);
- for TikTok links it uses TikTok's oEmbed endpoint (`tiktok.com/oembed`);
- for itch.io games it reads the creator's public game feed (`itch.io/games/by-<creator>.xml`);
- for Roblox game links it uses Roblox's public game APIs (`apis.roblox.com`, `games.roblox.com`, `thumbnails.roblox.com`);
- for GitHub repository links it calls the public GitHub API (`api.github.com`). You can turn this off in settings.

Images and icons in cards load straight from the linked sites. The plugin uses no third-party services, no analytics and no accounts.

## Clipboard

The plugin reads the clipboard only when you run **Insert card from clipboard link**, and writes to it only when you copy a card's link.

## Custom style

You can restyle cards with a CSS snippet through these variables on `.mpl-root`: `--mpl-radius`, `--mpl-bg`, `--mpl-bg-hover`, `--mpl-border`, `--mpl-border-hover`, `--mpl-accent`, `--mpl-shadow`.

---

## Русская версия

Плагин превращает вставленные ссылки в карточки с превью: обложка, заголовок, описание, иконка сайта. Оформление берётся из вашей темы, поэтому карточки хорошо смотрятся и в светлой, и в тёмной теме.

### Возможности

- **Вставка ссылки в пустую строку** открывает меню: карточка, обложка, плашка или оставить ссылкой. В настройках можно сделать карточку сразу или отключить это совсем.
- **Три вида:** карточка (картинка слева, текст справа), обложка (большая картинка сверху), плашка (это плашка в тексте: строка остаётся обычным текстом, и до и после неё можно писать). Правый клик по плашке → «Карточка» или «Обложка» превращает её обратно в блок.
- **Вид подбирается по сайту**: YouTube, Vimeo, itch.io и подобные получают обложку.
- **GitHub**: звёзды и основной язык для ссылок на репозитории.
- **Кнопка копирования ссылки** появляется при наведении на карточку.
- **Меню карточки** (кнопка «⋯» или правый клик): сменить вид, обновить, скопировать ссылку, превратить обратно в обычную ссылку.
- **Переезд с Link Embed**: команда превращает блоки `embed` в заметке в карточки.
- **Плашки в тексте**: ссылку, вставленную посреди предложения, можно превратить в маленькую плашку прямо в строке. Она хранится как обычная Markdown-ссылка с пометкой `"pretty"`, так что без плагина остаётся нормальной ссылкой.

### Установка

1. Откройте **Настройки → Сторонние плагины** и выключите безопасный режим, если он включён.
2. Нажмите **Обзор**, найдите **My Pretty Links** и нажмите **Установить**.
3. Нажмите **Включить**.

### Как пользоваться

Скопируйте ссылку, вставьте её в пустую строку заметки и выберите вид в появившемся меню. Плагин загрузит превью и сохранит его в заметке в блоке `prettylink`. Достаточно указать только `url`, остальное плагин допишет сам.

### Сеть

Плагин выходит в сеть только когда вы вставляете ссылку или обновляете карточку: загружает саму страницу, для YouTube и TikTok использует их oEmbed, для игр itch.io читает открытую ленту игр автора, для игр Roblox использует открытые API Roblox, для репозиториев GitHub обращается к публичному API GitHub (это можно выключить в настройках). Картинки и иконки грузятся напрямую с сайтов. Сторонних сервисов, аналитики и аккаунтов нет.
