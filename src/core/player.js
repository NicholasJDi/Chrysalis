const { app } = require("electron");
const rpc = require("./rpc");
const Mpv = require("mpv").default;

// the mpv file (renamed to fix some issues with audio source display)
const path = 'src/resources/bin/Chrysalis';

async function startPlayer() {
	try {
		const player = await Mpv({
			args: [
				'--audio-client-name=Chrysalis',
				'--no-video', '--no-audio-display',
				'--pause'
			],
			path: path
		});

		app.on("will-quit", () =>{
			player.end();
		});

		// if the playlist is currently shuffled
		let shuffled = false;
		// the current loop mode, true = Playlist, false = None, null = Track.
		let looping = false;
		// the current status, true = Playing, false = Paused, null = Stopped.
		let playing = false;
		// the stopped id, this is used internally instead of 'playing'
		// -1 = playing/paused, 0 = stopped with no previous song, 1+ = the libraryId of the song that was playing before Chrysalis was stopped.
		let stopped = 0;
		// track index of mpvId -> LibraryId
		let idIndex = {};
		// if after 'player:replace' there is a untracked song
		let reloading = false;

		// built in methods
		rpc.handle("player:play-pause", async (event, id) => {
			try {
				if (typeof id === 'number') id = id.toString();
				const ids = Object.values(idIndex);
				if (playing !== true && ids.includes(id)) {
					const playlist = await player.get('playlist');
					const index = playlist.findIndex(song => idIndex[song.id] === id);
					if (index !== -1) {
						await player.command('playlist-play-index', index);
						await player.set('pause', false);
						stopped = -1;
						return await rpc.invoke('library:uri', playlist[index].filename);
					}
				} else if (stopped > 0) {
					const playlist = await player.get('playlist');
					const index = playlist.findIndex(song => idIndex[song.id] === stopped);
					if (index !== -1) {
						await player.command('playlist-play-index', index);
						await player.set('pause', false);
						stopped = -1;
						return await rpc.invoke('library:uri', playlist[index].filename);
					}
				} else if (stopped === 0) {
					await player.command('playlist-play-index', 0);
					await player.set('pause', false);
					stopped = -1;
					const playlist = await player.get('playlist');
					return await rpc.invoke('library:uri', playlist[0].filename);
				} else {
					const play = !await player.get('pause');
					await player.set('pause', play);
					return !play;
				}
			} catch (e) {
				console.error(`player:play-pause exception: ${e}`);
				return null;
			}
		});

		rpc.handle("player:play", async (event, id) => {
			try {
				if (typeof id === 'number') id = id.toString();
				const ids = Object.values(idIndex);
				if (ids.includes(id)) {
					const playlist = await player.get('playlist');
					const index = playlist.findIndex(song => idIndex[song.id] === id);
					if (index !== -1) {
						await player.command('playlist-play-index', index);
						await player.set('pause', false);
						stopped = -1;
						return await rpc.invoke('library:uri', playlist[index].filename);
					}
				} else if (stopped > 0) {
					const playlist = await player.get('playlist');
					const index = playlist.findIndex(song => idIndex[song.id] === stopped);
					if (index !== -1) {
						await player.command('playlist-play-index', index);
						await player.set('pause', false);
						stopped = -1;
						return await rpc.invoke('library:uri', playlist[index].filename);
					}
				} else if (stopped === 0) {
					await player.command('playlist-play-index', 0);
					await player.set('pause', false);
					stopped = -1;
				} else {
					await player.set('pause', false);
				}
			} catch (e) {
				console.error(`player:play exception: ${e}`);
			}
		});

		rpc.handle("player:pause", () => {
			try {
				player.set('pause', true);
			} catch (e) {
				console.error(`player:pause exception: ${e}`);
			}
		});

		rpc.handle("player:stop", async (event, unsafe) => {
			try {
				const pos = await player.get('playlist-pos');
				if (pos !== -1) {
					const playlist = await player.get('playlist');
					stopped = idIndex[playlist[pos].id];
					await player.set('pause', true);
					await player.command('stop', 'keep-playlist');
					await rpc.invoke('modules:subscribe', 'state-changed', null);
					playing = null;
				} else if (unsafe) {
					stopped = 0;
					await player.set('pause', true);
					await player.command('stop', 'keep-playlist');
					await rpc.invoke('modules:subscribe', 'state-changed', null);
					playing = null;
				}
			} catch (e) {
				console.error(`player:stop exception: ${e}`);
			}
		});

		rpc.handle("player:next", async () => {
			try {
				if (stopped === -1) {
					const pos = await player.get('playlist-pos');
					const count = await player.get('playlist-count') - 1;
					if (pos === count) {
						if (looping === false) {
							await rpc.invoke('player:stop');
							return;
						} else {
							await player.command('playlist-play-index', 0);
						}
					} else {
						await player.command('playlist-play-index', pos + 1);
					}
					await rpc.invoke('player:play');
				} else {
					await player.command('playlist-play-index', 0);
					await player.set('pause', false);
					stopped = -1;
				}
			} catch (e) {
				console.error(`player:next exception: ${e}`);
			}
		});

		rpc.handle("player:prev", async () => {
			try {
				if (stopped === -1) {
					let time = await rpc.invoke('player:time.get');
					const pos = await player.get('playlist-pos');
					if (time > 5) {
						await rpc.invoke('player:time.set', 0);
					} else {
						if (pos === 0) {
							if (looping === false) {
								await rpc.invoke('player:time.set', 0);
							} else {
								await player.command('playlist-play-index', await player.get('playlist-count') - 1);
								await rpc.invoke('player:play');
							}
						} else {
							await player.command('playlist-play-index', pos - 1);
							await rpc.invoke('player:play');
						}
					}
				} else {
					const count = await player.get('playlist-count') - 1;
					await player.command('playlist-play-index', count);
					await player.set('pause', false);
					stopped = -1;
				}
			} catch (e) {
				console.error(`player:prev exception: ${e}`)
			}
		});

		rpc.handle("player:loop", async (event, loop) => {
			try {
				await player.set('loop-file','no');
				await player.set('loop-playlist','no')
				if (loop) {
					await player.set('loop-playlist','inf');
				} else if (loop === null) {
					await player.set('loop-file','inf');
				}
				return loop;
			} catch (e) {
				console.error(`player:loop exception: ${e}`);
			}
		});

		rpc.handle("player:shuffle", (event, status) => {
			try {
				if (status !== null) shuffled = status;
				if (shuffled) {
					player.command('playlist-shuffle');
					if (status !== null) rpc.invoke('modules:subscribe', 'shuffle-changed', true);
				} else {
					player.command('playlist-unshuffle');
					if (status !== null) rpc.invoke('modules:subscribe', 'shuffle-changed', false);
				}
				return shuffled;
			} catch (e) {
				console.error(`player:shuffle exception: ${e}`);
			}
		});

		rpc.handle("player:replace", async (event, ids, paths) => {
			try {
				if (!ids?.length || !paths?.length || ids.length !== paths.length) return;
				reloading = false
				await player.command('playlist-clear');
				// check if caching is disabled
				//if (!rpc.invoke("settings:get", "settings:library/keep_playing"))
				//	await player.command('playlist-remove', 0);
				const playlist = await player.get('playlist');
				let song = -1;
				if (playlist.length) {
					song = idIndex[playlist[0].id];
					reloading = true
				}
				idIndex = {};
				for (const id of ids) {
					if (id === song) {
						reloading = false;
						const count = await player.get('playlist-count');
						await player.command('playlist-move', 0, count);
						const index = playlist[0].id;
						idIndex[index] = id;
					} else {
						const path = paths[ids.indexOf(id)];;
						if (path === -1) continue;
						const uri = await rpc.invoke('library:uri', path);
						const index = (await player.command('loadfile', uri, 'append')).playlist_entry_id;
						idIndex[index] = id;
					}
				}

				rpc.invoke('player:shuffle', null);
				rpc.invoke('modules:subscribe', 'playlist-changed');
			} catch (e) {
				console.error(`player:replace exception: ${e}`);
			}
		});

		rpc.handle("player:list", async () => {
			try {
				const playlist = await player.get('playlist');
				let list = (await Promise.allSettled(playlist.map(async song => `${idIndex[song.id]}: ${await rpc.invoke('library:uri', song.filename)}`))).map(promise => promise.value);
				if (reloading) list[0] = list[0].replace('undefined', '(cached)')
				return list;
			} catch (e) {
				console.error(`player:list exception: ${e}`);
			}
		});

		rpc.handle("player:time.get", async () => {
			try {
				const time = await player.get('time-pos');
				const position = Math.max(isNaN(time) ? 0 : time, 0);
				return position;
			} catch (e) {
				return 0;
			}
		});

		rpc.handle("player:time.set", async (event, time) => {
			try {
				await player.command('seek', time, 'absolute+exact');
				return await rpc.invoke('player:time.get');
			} catch (e) {
				console.error(`player:time.set exception: ${e}`);
			}
		});

		rpc.handle("player:time.shift", async (event, offset) => {
			try {
				await player.command('seek', offset, 'relative+exact');
				return await rpc.invoke('player:time.get');
			} catch (e) {
				console.error(`player:time.shift exception: ${e}`);
			}
		});

		rpc.handle("player:volume.get", async () => {
			try {
				return await player.get('volume');
			} catch (e) {
				console.error(`player:volume.get exception: ${e}`);
			}
		});

		rpc.handle("player:volume.set", async (event, volume) => {
			try {
				await player.set('volume', Math.abs(Math.min(volume, 130)));
				return await rpc.invoke('player:volume.get');
			} catch (e) {
				console.error(`player:volume.set exception: ${e}`);
			}
		});

		rpc.handle("player:volume.shift", async (event, offset) => {
			try {
				const volume = Math.max(Math.min(await rpc.invoke('player:volume.get') + offset, 130), 0);
				await player.set('volume', volume);
				return volume;
			} catch (e) {
				console.error(`player:volume.shift exception: ${e}`);
			}
		});

		rpc.handle("player:status", () => {
			try {
				return playing;
			} catch (e) {
				console.error(`player:status exception: ${e}`);
			}
		});

		rpc.handle("player:looping", () => {
			try {
				return looping;
			} catch (e) {
				console.error(`player:looping exception: ${e}`);
			}
		});

		rpc.handle("player:shuffled", () => {
			try {
				return shuffled;
			} catch (e) {
				console.error(`player:shuffled exception: ${e}`);
			}
		});

		// dangerous methods
		rpc.handle("player:get", async (event, ...args) => {
			try {
				return await player.get(...args);
			} catch (e) {
				console.error(`player:get exception: ${e}`);
			}
		});

		rpc.handle("player:set", async (event, ...args) => {
			try {
				return await player.set(...args);
			} catch (e) {
				console.error(`player:set exception: ${e}`);
			}
		});

		rpc.handle("player:on", async (event, ...args) => {
			try {
				return await player.on(...args);
			} catch (e) {
				console.error(`player:on exception: ${e}`);
			}
		});

		rpc.handle("player:observe", async (event, ...args) => {
			try {
				return await player.observe(...args);
			} catch (e) {
				console.error(`player:observe exception: ${e}`);
			}
		});

		rpc.handle("player:command", async (event, ...args) => {
			try {
				return await player.command(...args);
			} catch (e) {
				console.error(`player:command exception: ${e}`);
			}
		});

		// behavior
		player.observe("pause", paused => {
			playing = !paused;
			rpc.invoke('modules:subscribe', 'state-changed', playing);
		});

		player.observe("playlist-pos", async pos => {
			if (reloading && await player.get('playlist-pos') !== 0) {
				reloading = false
				await player.command('playlist-remove', 0);
			}

			let id = 0;
			if (pos === -1) {
				if (stopped === -1) await rpc.invoke('player:stop', true);
			} else {
				const playlist = await player.get('playlist');
				const current = playlist[await player.get('playlist-pos')];
				id = idIndex[current?.id] || 0;
			}

			await rpc.invoke('library:track-changed', id);
			await rpc.invoke('modules:subscribe', 'track-changed', id);
		});

		player.observe("loop-playlist", loop => {
			if (loop === "inf") {
				looping = true;
				rpc.invoke('modules:subscribe', 'loop-changed',true)
			} else {
				looping = false;
				rpc.invoke('modules:subscribe', 'loop-changed',false)
			}
		});
		player.observe("loop-file", loop => {
			if (loop === "inf") {
				looping = null;
				rpc.invoke('modules:subscribe', 'loop-changed',null)
			} else {
				looping = false;
				rpc.invoke('modules:subscribe', 'loop-changed',false)
			}
		});

		player.observe("time-pos", async () => {
			const position = await rpc.invoke('player:time.get');
			rpc.invoke('metadata:position-changed', position);
			rpc.invoke('modules:subscribe', 'position-changed', position);
		});

		player.observe("volume", volume => {
			rpc.invoke('modules:subscribe', 'volume-changed', volume);
		});

		player.observe("duration", async duration => {
			if (stopped !== -1) return;
			const pos = await player.get('playlist-pos');
			const playlist = await player.get('playlist');
			const current = playlist[pos];
			if (!current) return;
			id = idIndex[current.id];
			rpc.invoke('metadata:duration-changed', id, duration);
		});

		player.on("seek", async () => {
			rpc.invoke('modules:subscribe', 'seeked', await rpc.invoke('player:time.get'));
		});

		player.on("file-loaded", async () => {
			rpc.invoke('modules:subscribe', 'track-loaded');
			rpc.invoke('modules:subscribe', 'seeked', await rpc.invoke('player:time.get'));
		});

		// default stuff
		await rpc.invoke('player:volume.set', 50);
	} catch (e) {
		console.error(`Player failed to start ${e}`);
	}
}

module.exports = {
	startPlayer
};