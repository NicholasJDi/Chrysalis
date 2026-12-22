const { type } = require("os");
const rpc = require("../rpc");
const Path = require("path");

async function initialize() {
	// metadata
	rpc.invoke('settings:register.dynamic', 'song');

	// register
	const files = await rpc.invoke('electron:file.scan', "./src/resources/settings", "file");
	for (const schema of files) {
		await rpc.invoke("settings:register", JSON.parse(
			await rpc.invoke('electron:file.get',
			Path.join(schema.parentPath, schema.name)))
		);
	}

	rpc.invoke('settings:load', 'settings');
}

async function save() {
	for (const name of Object.keys(schema)) {
		await rpc.invoke('settings:save', name)
	}
}

// a dict of namespace to settings path
const directories = {};

// a dict of the namespaces that are dynamic, saved as { "<namespace>":{ "get": <func>, "set": <func> } }
const dynamic = {};

// a dict of the schema registered as a object (settings.general.catagory.setting ect)
//
// the schema a setting schema was added by is saved as 'schema' in each setting schema
const schema = {};

// a dict of the settings values that are not default (schema.settings.general.catagoy.setting ect)
//
// dynamic namespaces are managed by custom code, and will not be saved in this dict
const settings = {};

// register a dynamic settings namespace
//
// a dynamic settings namespace is a namespace that has multiple instances
// and are handled by custom code instead of being saved to files automatically
//
// for get, if the value is not saved, null should be returned which gives the default value to the requester. (if get is async the requester always gets a promise)
// for set if the value could not be set null should be returned, otherwise return what the value was set to.
rpc.handle("settings:register.dynamic", (event, namespace, get = (path, instance) => null, set = (path, instance, value) => null) => {
	dynamic[namespace] = {
		'get':get,
		'set':set
	};
});

// register a settings schema, 'name' is the name the settings file will be placed as under the settings directory
// (multiple schema's will be merged on save if they have the same name, settings are always all automatially saved on quit)
//
// additionally if the 'module' namespace is used it automatically maps to 'settings:modules/<name>/'
rpc.handle("settings:register", (event, newSchema, name = "settings") => {
	if (!newSchema || typeof newSchema !== "object" || Array.isArray(newSchema))
		throw new Error('Invalid Settings Schema');
	for (const key of Object.keys(newSchema)) {
		const value = newSchema[key];
		if (typeof value !== 'object' || Array.isArray(value)) continue;

		let path = value.location?.replace('module:', `settings:modules/${name}/`) || `settings:modules/${name}`;
		const sections = path.split(':');
		const namespace = sections.length === 2 ? sections[0] : 'settings';
		path = path.replace(`${namespace}:`,'');
		const fullPath = `${namespace}:${path}`;
		const entirePath = `${fullPath}${fullPath.startsWith(':') ? '' : '/'}${key}`;

		// set da value
		if (typeof value.schema !== "string")
			value.schema = name;
		if (!schema[fullPath])
			schema[fullPath] = {};
		schema[fullPath][key] = value;
		if (typeof value.namespace === "string")
			directories[value.namespace] = entirePath;
	}
	console.log(schema)
});


// get a setting at a settings path
// if a value does not exist and path is not within the schema, null is returned
//
// 'instance' points to what instance to access if the namespace is dynamic
rpc.handle("settings:get", (event, path, instance = 0) => {
	// regulate path
	const sections = path.split(':');
	const namespace = sections.length === 2 ? sections[0] : 'settings';
	path = path.replace(`${namespace}:`,'');
	
	const id = path.split('/').pop();
	path = path.slice(0, id.length * -1);
	if (path.endsWith('/')) path = path.slice(0, -1);
	
	const fullPath = `${namespace}:${path}`;
	const entirePath = `${fullPath}${fullPath.startsWith(':') ? '' : '/'}${id}`;

	// check if dynamic
	if (dynamic[namespace]) {
		const out = dynamic[namespace].get(`${path}${path ? '/' : ''}${id}`, instance);
		if (out === null)
			return rpc.invoke('settings:default', fullPath);
		return out;
	}

	// get da value
	const out = settings[schema[fullPath]?.[id]?.schema]?.[fullPath]?.[id];
	if (typeof out === "undefined")
		return rpc.invoke('settings:default', entirePath);

	return out;
});

// set a setting at a settings path
//
// 'instance' points to what instance to access if the namespace is dynamic
rpc.handle("settings:set", (event, path, value, instance = 0) => {
	// regulate path
	const sections = path.split(':');
	const namespace = sections.length === 2 ? sections[0] : 'settings';
	path = path.replace(`${namespace}:`,'');
	
	const id = path.split('/').pop();
	path = path.slice(0, id.length * -1);
	if (path.endsWith('/')) path = path.slice(0, -1);
	
	const fullPath = `${namespace}:${path}`;
	const entirePath = `${fullPath}${fullPath.startsWith(':') ? '' : '/'}${id}`;

	// type checking (TODO)
	const type = schema[fullPath]?.[id]?.type;
	

	// check if dynamic
	if (dynamic[namespace]) {
		return dynamic[namespace].set(`${path}${path ? '/' : ''}${id}`, instance, value);
	}

	// set da value
	const [setting, property] = id.split('.');

	if (property) {
		if (!schema[fullPath]?.[setting]) return null;
		if (typeof value === "string" && property === "namespace")
			directories[value] = entirePath.split('.')[0];
		schema[fullPath][setting][property] = value;
		return schema[fullPath][setting][property];
	} else {
		const name = schema[fullPath]?.schema;
		if (!settings[name]?.[fullPath])
			settings[name][fullPath] = {};

		settings[name][fullPath][setting] = value;
		return settings[name][fullPath][setting];
	}
});

// set a non dynamic setting no matter what (can cause things to explode)
rpc.handle("settings:set.absolute", (event, path, value) => {
	// regulate path
	const sections = path.split(':');
	const namespace = sections.length === 2 ? sections[0] : 'settings';
	path = path.replace(`${namespace}:`,'');
	
	const id = path.split('/').pop();
	path = path.slice(0, id.length * -1);
	if (path.endsWith('/')) path = path.slice(0, -1);
	
	const fullPath = `${namespace}:${path}`;

	// set da value
	const name = schema[fullPath]?.schema;
	if (!settings[name][fullPath])
		settings[name][fullPath] = {};

	settings[name][fullPath][id] = value;
	return settings[name][fullPath][id];
});

// get the default of a setting
// if not within the schema, null will be returned
rpc.handle("settings:default", (event, path) => {
	// regulate path
	const sections = path.split(':');
	const namespace = sections.length === 2 ? sections[0] : 'settings';
	path = path.replace(`${namespace}:`,'');
	
	const id = path.split('/').pop();
	path = path.slice(0, id.length * -1);
	if (path.endsWith('/')) path = path.slice(0, -1);
	
	const fullPath = `${namespace}:${path}`;


	const settingDefault = schema[fullPath]?.[id]?.default;
	if (typeof settingDefault !== "undefined")
		return settingDefault;

	// type default (TODO)


	return null;
});

// clamp a value to match a setting's properties
rpc.handle("settings:fix", (event, path, value) => {
	const sections = path.split(':');
	const namespace = sections.length === 2 ? sections[0] : 'settings';
	path = path.replace(`${namespace}:`,'');
	
	const id = path.split('/').pop();
	path = path.slice(0, id.length * -1);
	if (path.endsWith('/')) path = path.slice(0, -1);
	
	const fullPath = `${namespace}:${path}`;
});

// save settings by schema name
rpc.handle("settings:save", async (event, name) => {
	if (!settings[name]) return;

	await rpc.invoke('electron:file.set',
		Path.join(rpc.invoke('settings:path', 
			rpc.invoke('settings:get', 'settings:general/settings/settings_directory')
		), `${name}.json`),
		JSON.stringify(settings[name])
	)
});

// load settings by schema name
rpc.handle("settings:load", async (event, name) => {
	try {
		const saved = await rpc.invoke('electron:file.get',
			Path.join(rpc.invoke('settings:path', 
				rpc.invoke('settings:get', 'settings:general/settings/settings_directory')
			), `${name}.json`)
		)

		for (const path of Object.keys(saved)) {
			for (const setting of saved[path]) {
				rpc.invoke("settings:set.absolute",
					`${path}${path.endsWith(':') || path.endsWith('/') ? path : `${path}/`}${setting}`,
				saved[path][setting]);
			}
		}
	} catch {}
});


// helpers
rpc.handle("settings:path", (event, path) => {
	if (typeof path !== "string" || !path) throw new Error("Invalid Path")
	if (path.startsWith("~/"))
		path = Path.join(rpc.invoke('electron:home'), path.slice(2))
	const start = path.split('/')[0]
	const namespace = start.includes(':') ? start.split(':')[0] : null;
	if (namespace) {
		const path2 = rpc.invoke('settings:path', rpc.invoke('settings:get', directories[namespace]));
		path = path.replace(`${namespace}:`, path2.endsWith('/') || path2.endsWith(':') ? path2 : `${path2}/` );
	}
	return path;
});


module.exports = {
	initialize,
	save
};