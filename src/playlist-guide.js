import { DRINKS } from './drink-catalog.js';
import { FABRIC_STYLES } from './frog-outfits.js';
import { getPlaylistTheme, PLAYLIST_THEMES } from './playlist-themes.js';

const outfitQuestion = /^(?:what (?:is|are) (?:the (?:frog|mascot|avatar)|he|you) wearing|what(?: is)? (?:this|that|his|your|the frog) (?:costume|outfit)|who (?:is|are) (?:the (?:frog|mascot|avatar)|he|you) dressed (?:up )?as)(?: right now| here| today)?$/;
const propQuestion = /\b(?:what (?:is|are) (?:that|this|those|these) (?:floating |little )?(?:thing|object|prop|collectible|book|sword|star|toy|mask|plush|pot|helmet|crown)|what (?:is|are) (?:floating |sitting )?(?:next to|beside) (?:the (?:frog|mascot|machine)|him)|tell me about (?:the |that )?collectible)\b/;
const worldQuestion = /\b(?:(?:what|which) (?:playlist|world|theme) (?:is (?:this|that|active|selected)|am i (?:in|seeing|looking at)|did i (?:pick|select|choose))|what music goes with (?:this|that|the) (?:frog|outfit|world))\b/;
const playbackQuestion = /^(?:(?:what|which) (?:song|track|playlist|music) is (?:actually |currently )?playing(?: here| right now)?|(?:is|why is) (?:the |this )?(?:music|playlist|player|spotify) (?:actually |still |not )?(?:playing|paused)|what is playing(?: here| right now)?|what am i listening to(?: right now)?)$/;
const stateDescriptions = {
  playing: 'Spotify reports that the player is playing.',
  paused: 'The player is paused. You can resume it in the Spotify player.',
  buffering: 'Spotify is buffering. The player will update when audio starts.',
  error: 'The embedded player couldn’t load. You can open the playlist directly in Spotify.',
  loading: 'The Spotify player is loading.',
};
const playlistTaste = /^(?:(?:what|which) (?:kind of |sort of )?(?:music|playlists) (?:do(?:es)? (?:you|he|matthew|the frog) (?:like|listen to)|(?:is|are) (?:you|he|matthew|the frog) into)|which playlists (?:did|do) (?:you|he|matthew) (?:make|curate))$/;

const heldDrink = /\b(?:(?:what|which) (?:drink |bottle |can )?(?:is (?:the (?:frog|mascot|avatar)|he) (?:holding|drinking)|(?:is )?in (?:his|the (?:frog|mascot)) hands?)|is (?:that|it) a (?:bottle or (?:a )?can|can or (?:a )?bottle))\b/;
const wardrobe = /\b(?:(?:does|can) (?:the (?:frog|mascot|avatar)|he) (?:have|wear|change|switch)(?: into)? (?:any |different |other |more )?(?:clothes|costumes|outfits)|(?:change|switch) (?:the (?:frog|mascot)|his) (?:clothes|costume|outfit)|why does (?:the )?(?:whole )?(?:page|scene|background|frog) change.*\bplaylist)\b/;

function mascotCard(title, body, suggestions) {
  return {
    tag: 'Music & mascot', topicId: 'portfolio', noteId: 'interaction', behavior: 'playlist',
    title, body, suggestions, actions: [{ label: 'Explore Off duty', tab: 'activity' }],
  };
}

function describeDrink(stage) {
  const drink = Object.hasOwn(DRINKS, stage?.drinkKey) ? DRINKS[stage.drinkKey] : null;
  if (drink) {
    const container = stage.drinkKey === 'activity' ? 'glass bottle' : drink.kind;
    return mascotCard(drink.name, `He’s holding a **${drink.name}** ${container}. The frog keeps the drink you picked while you explore. **Back to vending machine** brings back his yellow Yoo-hoo carton.`, ['Can I make the frog take a sip?', 'Does the frog have different outfits?']);
  }
  const atHome = stage?.drinkKey === null;
  return mascotCard('The yellow Yoo-hoo carton', `${atHome ? 'He’s holding' : 'He starts with'} a yellow **Yoo-hoo carton**. Pick **Off duty** on the machine to swap it for a glass bottle of Yoo-hoo, or try a different key for another drink.`, ['Can I make the frog take a sip?', 'What happens when I pick a drink?']);
}

// The visible stage can preview one playlist without opening a player. Read
// both states when the question is asked, so a color reset or a new cover is
// reflected immediately. Only the curated catalog contributes links or copy.
export function playlistAnswer(query, stage) {
  const musicSubject = /\b(?:music|playlist|spotify|player)\b/.test(query);
  const asksToMute = /\b(?:mute|unmute)\b/.test(query);
  if (musicSubject && /\bunmute\b/.test(query)) {
    return { ...mascotCard('Hear the playlist', 'Open the Spotify player and press **Play**. If playback is running silently, check your browser tab and device volume. The **Sound on/off** button beside the chat controls the frog’s effects.', ['What is playing?', 'Which playlist is this?']), topicId: 'hobbies' };
  }
  const stopMusic = musicSubject && (asksToMute || /\b(?:turn (?:it|the music|this music|the playlist|the player) off|turn off (?:the |this )?(?:music|playlist|player)|(?:stop|pause) (?:the |this )?(?:music|playlist|spotify player))\b/.test(query));
  if (stopMusic || stage?.player?.selectedId && /^(?:please )?(?:pause|stop) it$/.test(query)) {
    const body = 'Press **Pause** inside the Spotify player for a break, or use **Close Spotify player and stop playback** (×) to stop and close it. The music-note button opens your playlists again.';
    return { ...mascotCard('Pause or stop the music', body, ['Which playlist is this?', 'What music do you like?']), topicId: 'hobbies' };
  }
  const soundControl = /\b(?:sound|sound effects|audio)\b/.test(query) && /\b(?:on|off|control|toggle|button|disable|enable|turn|switch|mute|unmute)\b/.test(query);
  if (soundControl || asksToMute && /^(?:(?:please|how (?:do|can) i|can i|where (?:do|can) i) )?(?:mute|unmute)(?: (?:it|this|the (?:frog|mascot|site|effects)))?$/.test(query)) {
    return mascotCard('Control the sound', 'The button beside the chat controls the frog’s sounds. If it says **Sound on**, press it to mute the frog. If it says **Sound off**, press it to hear the effects. For music, use **Pause** in the Spotify player.', ['Which playlist is this?', 'Can I make the frog take a sip?']);
  }
  if (heldDrink.test(query)) return describeDrink(stage);
  if (wardrobe.test(query) || /\b(?:change|customize|switch) (?:how (?:the|this) (?:site|page|scene) looks|(?:the |this )?(?:backdrop|background|color theme))\b/.test(query)) {
    return mascotCard('Eight playlists, eight outfits', 'Each playlist cover changes the backdrop, the frog’s outfit, and the collectible beside him. Open **Music** and try **Mood Junkie** for Finn’s white bear hat, then **Matthew** for the MF DOOM mask. You can browse the looks before pressing Play.', ['What music do you like?', getPlaylistTheme(stage?.worldId) ? 'What is that collectible?' : 'Why a frog mascot?']);
  }
  const favoritePlaylist = /^(?:what is |which is )?(?:your|his) favou?rite playlist$/.test(query);
  if (favoritePlaylist || playlistTaste.test(query) || /^(?:(?:your|his) )?favou?rite music$/.test(query)) {
    return {
      tag: 'Off duty', topicId: 'hobbies', noteId: 'overview', behavior: 'playlist',
      title: 'Two playlists to try',
      body: (favoritePlaylist ? 'I haven’t picked a favorite out of my eight public playlists, but try' : 'I curate eight public playlists. Try')
        + ' **Mood Junkie** for the mix paired with Finn’s world, or **Tune In**, a baile funk and phonk mix I made for a friend. Browse the covers in [Off duty](#/activity).',
      suggestions: ['Which playlist is this?', 'What is on your Off duty page?'],
      actions: [{ label: 'Browse my playlists', tab: 'activity' }],
    };
  }
  if (!stage) return null;
  if (/^(?:what|which) (?:other )?playlists (?:are there|can i (?:pick|choose|play))$/.test(query)) {
    return { ...mascotCard('The eight playlists', Object.values(PLAYLIST_THEMES).map(theme => theme.name).join(' · ') + '. Browse the covers in [Off duty](#/activity) or open **Music** on the machine.', ['What music do you like?', 'Which playlist is this?']), topicId: 'hobbies' };
  }
  if (/^(?:please )?play (?:something|some music|a song)$/.test(query)) {
    return mascotCard('Pick a playlist to play', 'Open **Music**, choose a cover, then press **Play** inside the Spotify player. You can also browse the eight playlists in [Off duty](#/activity).', ['Which playlist is this?', 'What am I listening to?']);
  }
  const playback = playbackQuestion.test(query) || query === 'what music is this';
  const prop = propQuestion.test(query);
  const creator = /^(?:who (?:made|curated|created) (?:this|that|the) playlist|whose playlist is this)$/.test(query);
  if (!playback && !prop && !creator && !outfitQuestion.test(query) && !worldQuestion.test(query)) return null;
  const visible = getPlaylistTheme(stage.worldId);
  const selection = getPlaylistTheme(stage.player?.selectedId);
  const theme = playback ? selection : visible || (creator && selection);
  let title, body;
  if (playback) {
    title = selection ? selection.name : 'The Spotify player';
    body = stage.player?.selectedId
      ? stateDescriptions[stage.player.phase] || 'A playlist is selected. Press Play in the Spotify player to listen.'
      : 'There’s no playlist open in the player. Open the music picker and select a cover to listen.';
    if (selection && !/\b(?:paused|buffering)\b/.test(query)) body += ` The selected playlist is **${selection.name}**. For the track title, look inside the player.`;
    if (query === 'what music is this' && visible && !selection) body += ` The scene is previewing **${visible.name}**.`;
  } else if (creator) {
    title = theme?.name || 'My Spotify playlists';
    body = theme ? `I curated **${theme.name}**. It’s one of the eight playlists I picked for this portfolio.` : 'I curated the eight playlists here. Open **Music** to choose one.';
  } else if (visible) {
    title = visible.name;
    const outfit = FABRIC_STYLES[visible.effect].outfit;
    body = prop
      ? `The collectible in **${visible.name}** is ${visible.collectible}.`
      : `This is the **${visible.name}** world. The frog wears ${outfit}.`;
  } else {
    title = 'The frog’s everyday look';
    body = 'The default frog wears a black top and a red visor. Open the music picker and browse the covers to see eight outfits, each paired with its own scene and collectible.';
  }
  return {
    tag: 'Music & mascot', topicId: 'hobbies', behavior: 'playlist', title, body,
    suggestions: visible && !prop
      ? ['What is that collectible?', 'What is on your Off duty page?']
      : [visible ? 'What is the frog wearing?' : 'Why a frog mascot?', 'What is on your Off duty page?'],
    actions: theme ? [{ label: 'Open playlist in Spotify', href: `https://open.spotify.com/playlist/${theme.id}` }] : [{ label: 'Off duty', tab: 'activity' }],
  };
}
