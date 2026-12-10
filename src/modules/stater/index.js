const Path = require("path");

let API;

let state = null;
let loading = false;

async function _init(api) {
	API = api;
	API.handle("save", () => {
		save()
	});
	API.handle("load", () => {
		load()
	});
	load();
}

async function save() {
	try {
		await API.invoke('electron:file.set',
			Path.join(API.invoke('settings:path', API.invoke('settings:get', 'settings:general/chrysalis/directory')), 'state.json'),
			JSON.stringify(state, null, '\t')
		);
	} catch (e) {
		console.warn(`stater@chrysalis:save exception: ${e}`);
	}
}

async function load() {
	loading = true;
	try {
		state = JSON.parse(
			await API.invoke('electron:file.get',
				Path.join(API.invoke('settings:path', API.invoke('settings:get', 'settings:general/chrysalis/directory')), 'state.json')
			)
		);
		if (state) {
			if (state.volume !== undefined) {
				await API.invoke('player:volume.set', state.volume);
			}
			if (state.looping !== undefined) {
				await API.invoke('player:loop', state.looping);
			}
			if (state.shuffled !== undefined) {
				await API.invoke('player:shuffle', state.shuffled);
			}
			if (state.id) {
				await API.invoke('player:play', state.id)
				if (!state.playing) {
					await API.invoke('player:pause');
				}
				if (!state.time) {
					loading = false;
				}
			}
		}
	} catch (e) {
		console.warn(`stater@chrysalis:load exception: ${e}`);
	}
	if (!state) {
		state = {};
		loading = false;
	}
	state.version = await API.invoke('app:version');
}

async function _quitRequested() {
	await save();
}

function _trackChanged(id) {
	if (id === 0) {
		delete state.id
		delete state.playing;
		delete state.time;
	} else {
		state.id = id;
	}
}

function _loopChanged(looping) {
	state.looping = looping;
}

function _shuffleChanged(shuffle) {
	state.shuffled = shuffle;
}

function _stateChanged(playing) {
	state.playing = playing;
}

function _positionChanged(time) {
	state.time = time;
}

function _volumeChanged(volume) {
	state.volume = volume;
}

function _trackLoaded() {
	if (loading) {
		API.invoke('player:time.set', state.time);
		loading = false;
	}
}

module.exports = {
	_init,
	_quitRequested,
	_trackChanged,
	_loopChanged,
	_shuffleChanged,
	_stateChanged,
	_positionChanged,
	_volumeChanged,
	_trackLoaded
};