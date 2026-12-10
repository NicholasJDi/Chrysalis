const rpc = require("./rpc");
const { systemPreferences } = require("electron");
const fs = require("fs/promises")
const Path = require("path");
const { fileTypeFromFile } = require("file-type")
const os = require("os");

rpc.handle("electron:system.accent-color", () => {
	return systemPreferences.getAccentColor();
});

rpc.handle("electron:file.get", async (event, path) => {
	return await fs.readFile(
		path, 'utf8'
	);
});

rpc.handle("electron:file.set", async (event, path, content) => {
	await fs.mkdir(Path.dirname(path), { recursive: true });
	await fs.writeFile(
		path,
		content,
	);
});

rpc.handle("electron:file.scan", async (event, path, type = "file", recursive = undefined) => {
	const entries = await fs.readdir(path, {withFileTypes: true, recursive: recursive});
	if (type === "file") {
		return entries.filter(entry => entry.isFile());
	} else if (type === "directory") {
		return entries.filter(entry => entry.isDirectory());
	} else {
		const out = await Promise.all(
			entries.map(async entry => await fileTypeFromFile(
				Path.join(entry.parentPath, entry.name)
			)?.mime === type)
		); // this func seems to just return undefined, maybe it cant access inside the exicutable but idk
		return out.filter(bool => bool === true);
	}
});

rpc.handle("electron:home", () => {
	return os.homedir();
});