async function grabAccentColor() {
	const accent = await Electron.getAccentColor();
	document.body.style.setProperty("--system-accent-color", accent);
}

grabAccentColor();