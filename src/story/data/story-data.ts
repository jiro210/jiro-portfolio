/**
 * Toàn bộ nội dung của /world chỉnh được từ /admin/story: lời thoại, câu hỏi, manh mối, mật mã, luật chơi, khe animation.
 * File này là giá trị mặc định. Admin chỉ lưu phần khác đi vào site_settings (key `story`), mergeStory() ghép lại.
 * Không import gì để test được bằng node.
 */
export type L = { vi: string; en: string };
export type Layer = 'full' | 'upper';
export type AnimSlot = {
  id: string; group: string; actor: 'mc' | 'hands'; label: string; when: string;
  loop: boolean; layer: Layer; blend: number; frames: number;
  /** khoảnh khắc trong clip mà game cần (ví dụ tay chạm đèn) */
  event?: string; eventTime?: number; seam?: string;
  /** dáng dựng bằng code, dùng khi chưa có clip */
  pose?: string;
};
export type AnimOverride = { url?: string; clip?: string; loop?: boolean; layer?: Layer; blend?: number; inPlace?: boolean; eventTime?: number };
export type Question = { id: string; q: L; options: { t: L; ok: boolean; reply: L }[] };
export type Painting = { src: string; title: L; caption: L };
export type Rules = { hintDelay: number; askEvery: number; waitFar: number; waitNear: number; bumpCool: number };
export type Story = {
  lines: Record<string, L[]>;
  questions: Question[];
  riddles: Question[];
  clues: { title: L; text: L }[];
  code: string;
  rules: Rules;
  anims: Record<string, AnimOverride>;
  paintings: Painting[];
  handsUrl: string;
  /** Video chạy lúc tải trang /world; hết video là vào game luôn (màn hình ngang / dọc). */
  loadingVideo: string;
  loadingVideoPhone: string;
};

const l = (vi: string, en: string): L => ({ vi, en });
const slot = (id: string, group: string, label: string, when: string, o: Partial<AnimSlot> = {}): AnimSlot =>
  ({ id, group, actor: id.startsWith('Player_') ? 'hands' : 'mc', label, when, loop: false, layer: 'full', blend: 0.25, frames: 60, ...o });
const loop = { loop: true, frames: 90, blend: 0.3 } as const;

export const GROUPS = ['Di chuyển', 'Cốt truyện', 'Rảnh tay', 'Va chạm', 'Chạm vào người', 'Trò chuyện', 'Theo tư thế người chơi', 'Tay người chơi'] as const;

export const ANIM_SLOTS: AnimSlot[] = [
  slot('MC_Idle_Base', 'Di chuyển', 'Đứng chờ', 'mọi lúc đứng yên', { ...loop, frames: 120 }),
  slot('MC_Walk_Guide', 'Di chuyển', 'Đi bộ', 'mọi lúc di chuyển (in-place)', { ...loop, frames: 33, seam: 'frame cuối khớp frame đầu' }),

  slot('MC_Wake_Lean', 'Cốt truyện', 'Tựa tường ngủ gật', 'trong lúc tải', { ...loop, pose: 'lean', seam: 'cuối khớp đầu MC_Idle_Base' }),
  slot('MC_Reach_Offer', 'Cốt truyện', 'Chìa tay trước khi kéo', 'mở mắt xong, tới sát người chơi', { layer: 'upper', frames: 30, pose: 'reach' }),
  slot('MC_Pull_Player', 'Cốt truyện', 'Vừa đi vừa kéo tay', 'đoạn kéo ở đầu hành lang', { ...loop, layer: 'upper', pose: 'pull' }),
  slot('MC_Freed_Puzzled', 'Cốt truyện', 'Quay lại thắc mắc', 'người chơi giật tay ra', { frames: 75, pose: 'shrug' }),
  slot('MC_Look_Painting', 'Cốt truyện', 'Ngắm tranh', 'dừng ở khung tranh', { ...loop, layer: 'upper', pose: 'chin' }),
  slot('MC_Pick_Lantern', 'Cốt truyện', 'Cúi nhặt đèn', 'giữa hành lang', { frames: 80, event: 'đèn vào Socket_RightHand', eventTime: 1.3, pose: 'pick', seam: 'cuối là tư thế cầm đèn' }),
  slot('MC_Hold_Lantern', 'Cốt truyện', 'Cầm đèn (chỉ thân trên)', 'từ lúc nhặt tới lúc đặt', { ...loop, layer: 'upper', pose: 'hold' }),
  slot('MC_Beckon_Call', 'Cốt truyện', 'Vẫy gọi', 'sau khi nhặt đèn', { layer: 'upper', frames: 66, pose: 'beckon' }),
  slot('MC_Push_Door', 'Cốt truyện', 'Đẩy cửa lớn', 'tới cuối hành lang', { frames: 90, event: 'cửa bắt đầu mở', eventTime: 0.6, pose: 'door' }),
  slot('MC_Turn_Ask', 'Cốt truyện', 'Quay nửa người hỏi', 'hỏi "Bạn sẵn sàng chưa?"', { ...loop }),
  slot('MC_Talk_Point', 'Cốt truyện', 'Vừa nói vừa chỉ', 'nhánh "Ý bạn là sao?"', { layer: 'upper', frames: 120, pose: 'point' }),
  slot('MC_Talk_Nape', 'Cốt truyện', 'Gãi gáy', 'nhánh "Ý bạn là sao?"', { layer: 'upper', frames: 120, pose: 'nape' }),
  slot('MC_Talk_Chin', 'Cốt truyện', 'Chống cằm', 'nhánh "Ý bạn là sao?"', { layer: 'upper', frames: 120, pose: 'chin' }),
  slot('MC_Talk_Shrug', 'Cốt truyện', 'Nhún vai', 'nhánh "Ý bạn là sao?"', { layer: 'upper', frames: 120, pose: 'shrug' }),
  slot('MC_Take_Hand', 'Cốt truyện', 'Nắm tay kéo vào', 'trước cửa phòng', { layer: 'upper', frames: 45, pose: 'pullL' }),
  slot('MC_Place_Lantern', 'Cốt truyện', 'Đặt đèn lên bàn', 'vừa vào phòng', { frames: 75, event: 'đèn rời tay', eventTime: 1.2, pose: 'reach' }),
  slot('MC_Wave_Farewell', 'Cốt truyện', 'Vẫy tạm biệt', 'người chơi không tham gia, hoặc ra cửa', { frames: 60, pose: 'beckon' }),

  slot('MC_Idle_Chin', 'Rảnh tay', 'Đứng nghĩ', 'trong phòng và lúc chờ', { ...loop, pose: 'chin' }),
  slot('MC_Idle_Stretch', 'Rảnh tay', 'Vươn vai', 'trong phòng và lúc chờ', { frames: 90, pose: 'stretch' }),
  slot('MC_Idle_Yawn', 'Rảnh tay', 'Ngáp', 'trong phòng và lúc chờ', { frames: 75, pose: 'yawn' }),
  slot('MC_Idle_LookAround', 'Rảnh tay', 'Nhìn quanh', 'trong phòng và lúc chờ', { frames: 120 }),
  slot('MC_Idle_Akimbo', 'Rảnh tay', 'Chống hông', 'trong phòng và lúc chờ', { ...loop, pose: 'akimbo' }),
  slot('MC_Idle_Nape', 'Rảnh tay', 'Xoa gáy', 'trong phòng và lúc chờ', { frames: 90, pose: 'nape' }),
  slot('MC_Idle_Mirror', 'Rảnh tay', 'Đứng trước gương', 'điểm tuần tra: gương', { ...loop, pose: 'chin' }),
  slot('MC_Idle_Window', 'Rảnh tay', 'Nhìn mưa ngoài cửa sổ', 'điểm tuần tra: cửa sổ', { ...loop, pose: 'akimbo' }),
  slot('MC_Idle_Sit', 'Rảnh tay', 'Ngồi mép giường', 'điểm tuần tra: giường', { ...loop, pose: 'sit' }),

  slot('MC_Bump_Startle', 'Va chạm', 'Giật mình lùi lại', 'va lần 1 từ phía trước', { frames: 45, blend: 0.15, pose: 'flinch' }),
  slot('MC_Bump_Behind', 'Va chạm', 'Giật nảy vì va từ sau', 'va lần 1 từ phía sau', { frames: 45, blend: 0.1, pose: 'flinch' }),
  slot('MC_Bump_Annoyed', 'Va chạm', 'Khó chịu, lắc đầu', 'va lần 2', { frames: 80, pose: 'cross' }),
  slot('MC_Bump_Angry', 'Va chạm', 'Quay lưng giận', 'va lần 3', { ...loop, pose: 'cross' }),

  slot('MC_Touch_Head_Shy', 'Chạm vào người', 'Bị xoa đầu: ngượng', 'xoa đầu lần 1', { frames: 75, pose: 'nape' }),
  slot('MC_Touch_Head_Annoyed', 'Chạm vào người', 'Bị xoa đầu: gạt ra', 'xoa đầu lần 2 trở đi', { frames: 60, pose: 'shield' }),
  slot('MC_Touch_Shoulder', 'Chạm vào người', 'Bị vỗ vai', 'vỗ vai', { frames: 60, pose: 'shrug' }),
  slot('MC_Touch_Hand', 'Chạm vào người', 'Được nắm tay', 'nắm tay', { frames: 75, pose: 'reach' }),
  slot('MC_Touch_Back', 'Chạm vào người', 'Bị chọc lưng', 'chọc lưng từ phía sau', { frames: 45, blend: 0.1, pose: 'flinch' }),
  slot('MC_Show_Item', 'Chạm vào người', 'Xem đồ người chơi đưa', 'đưa đồ đang cầm cho xem', { frames: 75, pose: 'chin' }),

  slot('MC_Talk_Who', 'Trò chuyện', 'Kể về mình', 'hỏi "Bạn là ai?"', { frames: 90, pose: 'nape' }),
  slot('MC_Talk_Where', 'Trò chuyện', 'Chỉ quanh phòng', 'hỏi "Đây là đâu?"', { frames: 90, pose: 'point' }),
  slot('MC_Talk_Hint', 'Trò chuyện', 'Gợi ý', 'xin gợi ý', { frames: 100, pose: 'chin' }),
  slot('MC_Ask_Player', 'Trò chuyện', 'Chủ động lại hỏi', 'mỗi khoảng 35 giây', { frames: 90, pose: 'point' }),
  slot('MC_Answer_Correct', 'Trò chuyện', 'Gật đầu đồng tình', 'trả lời đúng câu đố', { frames: 60, pose: 'akimbo' }),
  slot('MC_Answer_Wrong', 'Trò chuyện', 'Lắc đầu', 'trả lời sai câu đố', { frames: 60, pose: 'cross' }),
  slot('MC_Apology_Accept', 'Trò chuyện', 'Bỏ qua lỗi', 'người chơi xin lỗi', { frames: 75 }),
  slot('MC_Ignore_Turn', 'Trò chuyện', 'Hừ, mặc kệ', 'chọn "Kệ bạn"', { frames: 60, pose: 'cross' }),
  slot('MC_Excuse_Me', 'Trò chuyện', 'Xin đường', 'người chơi đứng chắn lối', { layer: 'upper', frames: 45, pose: 'reach' }),

  slot('MC_React_Crouch', 'Theo tư thế người chơi', 'Cúi nhìn theo', 'người chơi ngồi cúi gần đó', { frames: 75, pose: 'lookdown' }),
  slot('MC_React_Lie', 'Theo tư thế người chơi', 'Đứng nhìn xuống', 'người chơi nằm ra sàn', { frames: 90, pose: 'akimbo' }),
  slot('MC_React_Jump', 'Theo tư thế người chơi', 'Giật mình vì nhảy', 'người chơi nhảy gần đó', { frames: 45, pose: 'flinch' }),
  slot('MC_Sit_Beside', 'Theo tư thế người chơi', 'Ngồi xuống bên cạnh', 'người chơi nằm trên giường', { ...loop, pose: 'sit' }),

  slot('Player_Hold_Item', 'Tay người chơi', 'Cầm đồ tay phải', 'đang cầm vật', { ...loop, layer: 'upper' }),
  slot('Player_Pick_Item', 'Tay người chơi', 'Nhặt đồ', 'bấm E vào đồ vật', { frames: 20, blend: 0.1 }),
  slot('Player_Touch_Head', 'Tay người chơi', 'Xoa đầu', 'bấm E ở đầu nhân vật', { frames: 36, blend: 0.1 }),
  slot('Player_Touch_Shoulder', 'Tay người chơi', 'Vỗ vai', 'bấm E ở vai', { frames: 24, blend: 0.1 }),
  slot('Player_Hold_Hand', 'Tay người chơi', 'Nắm tay', 'bấm E ở tay', { frames: 40, blend: 0.15 }),
  slot('Player_Poke_Back', 'Tay người chơi', 'Chọc lưng', 'bấm E sau lưng', { frames: 20, blend: 0.1 }),
  slot('Player_Show_Item', 'Tay người chơi', 'Đưa đồ cho xem', 'bấm "Đưa cho xem"', { frames: 45, blend: 0.15 }),
];

const LINES: Record<string, L[]> = {
  wake: [l('Cuối cùng cũng tới.', 'You finally made it.')],
  go: [l('Đi thôi.', "Let's go.")],
  keepUp: [l('Này, nhanh lên.', 'Hey, keep up.'), l('Tôi đợi đây.', 'I am waiting.')],
  freed: [l('Ơ… sao lại giật ra?', 'Hey… why did you pull away?'), l('Tay tôi lạnh quá à?', 'Is my hand that cold?')],
  freedWait: [l('Thôi được. Bạn tự đi, tôi đợi.', 'Fine. Walk on your own, I will wait.')],
  walkedOff: [l('Không thích bị kéo à. Vậy đi theo tôi.', 'Not a fan of being pulled. Follow me then.')],
  pic2: [l('Bức này… hình như tôi vẽ nó trong một đêm mưa.', 'This one… I think I painted it on a rainy night.')],
  pic3: [l('Còn bức kia, để lần sau kể.', 'That one is a story for later.')],
  lamp: [l('Chờ đã. Cái đèn…', 'Wait. The lamp…')],
  thisWay: [l('Lối này.', 'This way.')],
  here: [l('Tới rồi.', 'Here we are.')],
  comeHere: [l('Lại đây nào.', 'Come here.')],
  askReady: [l('Bạn sẵn sàng chưa?', 'Are you ready?')],
  askReadyAgain: [l('Giờ thì bạn sẵn sàng chưa?', 'So, are you ready now?')],
  talk1: [l('Sau cánh cửa này là phòng của tôi. Đúng hơn, là những gì còn lại của nó.', 'Behind this door is my room. Or what is left of it.')],
  talk2: [l('Lối ra nằm tận bên trong, và nó đang khóa. Một mình tôi không mở được.', 'The way out is deep inside, and it is locked. I cannot open it alone.')],
  talk3: [l('Cái hộp giữ chìa thiếu một núm số, còn mấy con số thì tôi quên sạch.', 'The box with the key is missing a dial, and I have forgotten every digit.')],
  talk4: [l('Nghe đơn giản nhỉ? Tôi cũng từng nghĩ vậy.', 'Sounds simple? I thought so too.')],
  good: [l('Được.', 'Good.')],
  decline: [l('…Cũng được. Hẹn gặp lại.', '…All right. Another time.')],
  giveHand: [l('Đưa tay đây.', 'Give me your hand.')],
  comeOn: [l('Đi nào.', 'Come on.')],
  putLamp: [l('Cửa đóng rồi. Để tôi đặt đèn xuống đã.', 'The door is shut. Let me put the lamp down.')],
  lookAround: [l('Xem quanh đi. Trên bàn có cuốn nhật ký.', 'Look around. There is a diary on the table.')],
  farewell: [l('Đi đi. Nhớ quay lại.', 'Go. Come back some day.')],
  excuse: [l('Cho tôi qua một chút.', 'Let me through.'), l('Nhường tôi một bước nhé.', 'Give me a step, will you.')],

  bump1: [l('Ơ! Đi cẩn thận chứ.', 'Oh! Watch where you are going.'), l('Ui… giật cả mình.', 'Whoa… you made me jump.'), l('Chỗ này rộng lắm mà.', 'There is plenty of room here.')],
  bumpBack: [l('Á! Đừng lù lù sau lưng tôi thế.', 'Ah! Do not sneak up behind me.'), l('Ai đấy?! …À, bạn.', 'Who is that?! …Oh. You.')],
  bump2: [l('Lại nữa? Tôi đứng đây rõ ràng mà.', 'Again? I am standing right here.'), l('Bạn cố ý đúng không?', 'You are doing that on purpose.')],
  bump3: [l('…Tôi không nói chuyện với bạn nữa.', '…I am not talking to you anymore.'), l('Đủ rồi. Tự tìm đi.', 'Enough. Find it yourself.')],

  touchHead1: [l('Hả… làm gì thế?', 'Huh… what are you doing?'), l('Tóc tôi rối hết bây giờ.', 'You are messing up my hair.')],
  touchHead2: [l('Đủ rồi đấy.', 'That is enough.'), l('Tôi không phải mèo.', 'I am not a cat.')],
  touchShoulder: [l('Sao, tìm được gì rồi à?', 'What, did you find something?'), l('Gì thế?', 'Yes?'), l('Vỗ nhẹ thôi.', 'Gently.')],
  touchHand: [l('…Tay bạn ấm thật.', '…Your hand is warm.'), l('Giờ lại muốn được kéo à?', 'Now you want to be pulled?')],
  touchBack: [l('Á! Đừng chọc lưng tôi.', 'Ah! Do not poke my back.'), l('Buồn lắm đấy!', 'That tickles!')],
  show_lamp: [l('Cẩn thận, đừng làm đổ dầu.', 'Careful, do not spill the oil.')],
  show_shard: [l('Mảnh gương đấy. Đừng cứa vào tay.', 'A mirror shard. Do not cut yourself.')],
  show_note: [l('Chữ tôi đấy… xấu thật.', 'My handwriting… terrible.')],
  show_knob: [l('Đúng nó rồi. Gắn vào hộp đi.', 'That is the one. Put it on the box.')],
  show_key: [l('Chìa đó… tôi cứ tưởng mất rồi.', 'That key… I thought it was lost.')],

  reactCrouch: [l('Tìm gì dưới đó thế?', 'Looking for something down there?')],
  reactLie: [l('Sàn lạnh đấy, dậy đi.', 'The floor is cold. Get up.')],
  reactJump: [l('Nhảy gì mà nhảy.', 'Stop hopping around.')],
  reactBed: [l('Mệt thì nghỉ một lát. Mưa còn lâu mới tạnh.', 'Rest a while. The rain is not stopping soon.')],

  mutterMirror: [l('…Mặt gương này không còn nhận ra tôi nữa.', '…This mirror does not know me anymore.')],
  mutterBed: [l('Nghỉ chân một chút.', 'Let me sit for a moment.')],
  mutterTable: [l('Cái hộp này từng có bốn núm số.', 'This box used to have four dials.')],
  mutterWindow: [l('Đêm nào sấm cũng đánh đúng bấy nhiêu tiếng.', 'Every night the thunder strikes the same number of times.')],

  who: [l('Tôi á? Tôi cũng đang cố nhớ lại đây.', 'Me? I am still trying to remember.'), l('Người nghe được màu. Ít nhất là từng nghe được.', 'Someone who hears colors. Used to, at least.')],
  where: [l('Phòng của tôi. Cánh cửa cuối phòng là lối ra duy nhất.', 'My room. The door at the far end is the only way out.')],
  okay: [l('Ổn. Chỉ là phòng này làm tôi nhớ nhiều thứ quá.', 'I am fine. This room just makes me remember too much.'), l('Bạn hỏi vậy là tôi thấy đỡ rồi.', 'Better, now that you asked.')],
  sorry: [l('…Được rồi. Lần sau nhìn đường nhé.', '…Fine. Look where you walk next time.')],
  ignore: [l('Hừ.', 'Hmph.')],
  what: [l('Gì thế?', 'Yes?'), l('Sao nào?', 'What is it?')],
  whatAnnoyed: [l('Chuyện gì nữa đây?', 'What now?')],
  whatAngry: [l('…Gì?', '…What?')],
  askDrop: [l('Thôi, để lúc khác.', 'Never mind. Later.')],
  knobWant: [l('Núm số hả? Tôi giữ đây. Trả lời được hai câu thì đưa.', 'The dial? I have it. Answer two riddles and it is yours.')],
  knobGive: [l('Được. Của bạn đấy. Gắn vào hộp đi.', 'All right. It is yours. Put it on the box.')],
  knobWrong: [l('Sai rồi. Nghĩ lại đi, lát hỏi tiếp.', 'Wrong. Think it over and ask me again.')],
  knobHave: [l('Đưa rồi còn gì. Xem trong túi đi.', 'I already gave it to you. Check your bag.')],

  tooHigh: [l('Cao quá. Phải nhảy lên mới với tới.', 'Too high. Jump to reach it.')],
  needLie: [l('Gầm giường thấp. Phải nằm xuống mới nhìn được.', 'The bed is low. Lie down to look under it.')],
  tooDark: [l('Tối quá, không thấy gì. Cần đèn.', 'Too dark to see. You need the lamp.')],
  mirrorHole: [l('Gương khuyết một mảnh ở góc.', 'A piece is missing from the mirror.')],
  sillDark: [l('Bệ cửa có vết gì đó, tối quá không đọc được.', 'Something is scratched on the sill, too dark to read.')],
  boxNoKnob: [l('Hộp có bốn số mà chỉ còn ba núm. Thiếu một cái.', 'Four digits, three dials. One is missing.')],
  lockedNoKey: [l('Cửa khóa. Cần chìa.', 'Locked. You need a key.')],
  lockedHold: [l('Cầm chìa trên tay đã.', 'Hold the key in your hand first.')],

  hintDiary: [l('Cuốn nhật ký nằm trên bàn, cạnh đèn.', 'The diary is on the table, next to the lamp.')],
  hintLamp: [l('Cầm cây đèn trên bàn đi. Chỗ tối sẽ cần đến.', 'Take the lamp. Dark places will need it.')],
  hintShard: [l('Gương thiếu một mảnh. Cúi xuống tìm quanh chân bàn.', 'A mirror piece is missing. Crouch and search by the table legs.')],
  hintMirror: [l('Cầm mảnh gương trên tay rồi gắn vào gương.', 'Hold the shard and fit it into the mirror.')],
  hintBed: [l('Cầm đèn lại cạnh giường rồi nằm xuống nhìn gầm.', 'Bring the lamp to the bed, lie down and look under it.')],
  hintTin: [l('Trên nóc tủ có gì đó. Đứng gần rồi nhảy lên.', 'Something is on top of the wardrobe. Stand close and jump.')],
  hintSill: [l('Cầm đèn soi bệ cửa sổ.', 'Hold the lamp to the window sill.')],
  hintKnob: [l('Hộp thiếu một núm số. Lại hỏi người cùng phòng.', 'The box is missing a dial. Ask your roommate.')],
  hintFit: [l('Lại hộp khóa mà gắn núm vào.', 'Go to the box and fit the dial.')],
  hintCode: [l('Thứ tự trong nhật ký: ánh mắt, giấc ngủ, cơn bão, lời hứa.', 'The diary order: gaze, sleep, storm, promise.')],
  hintHold: [l('Cầm chiếc chìa trong túi đồ đi.', 'Take the key out of your bag.')],
  hintDoor: [l('Cánh cửa ở cuối phòng.', 'The door at the far end of the room.')],
  hintWait: [l('Đang chờ bạn. Lại gần hơn.', 'Waiting for you. Come closer.')],
  hintFollow: [l('Đi theo sau.', 'Follow.')],
};

const q = (id: string, question: L, ...options: [L, boolean, L][]): Question => ({ id, q: question, options: options.map(([t, ok, reply]) => ({ t, ok, reply })) });

export const DEFAULT_STORY: Story = {
  lines: LINES,
  questions: [
    q('thunder', l('Bạn có sợ sấm không?', 'Are you afraid of thunder?'),
      [l('Có, một chút.', 'A little.'), true, l('Vậy đứng gần đèn vào.', 'Stay near the lamp, then.')],
      [l('Không.', 'No.'), true, l('Gan thật. Tôi thì có.', 'Brave. I am.')]),
    q('color', l('Theo bạn, màu nào nghe ồn nhất?', 'Which color sounds the loudest to you?'),
      [l('Đỏ.', 'Red.'), true, l('Ừ, đỏ cứ gõ trống trong đầu tôi.', 'Yes, red keeps drumming in my head.')],
      [l('Xanh.', 'Blue.'), true, l('Xanh á? Với tôi nó chỉ thì thầm.', 'Blue? It only whispers to me.')],
      [l('Trắng.', 'White.'), true, l('Trắng là lúc sấm chớp. Đúng là ồn.', 'White is lightning. Loud indeed.')]),
    q('after', l('Ra được ngoài rồi thì bạn làm gì đầu tiên?', 'What will you do first once you are out?'),
      [l('Đi xem tranh tiếp.', 'Look at more art.'), true, l('Vậy nhớ ghé trang của tôi.', 'Then visit my page.')],
      [l('Ngủ một giấc.', 'Sleep.'), true, l('Nghe hợp lý ghê.', 'Sounds about right.')]),
    q('stay', l('Nếu cửa không mở được, bạn có ở lại không?', 'If the door never opens, would you stay?'),
      [l('Ở lại.', 'I would stay.'), true, l('…Đừng nói thế. Tôi tin thật đấy.', '…Do not say that. I might believe you.')],
      [l('Tôi sẽ tìm lối khác.', 'I would find another way.'), true, l('Tốt. Tôi cũng muốn ra.', 'Good. I want out too.')]),
  ],
  riddles: [
    q('hole', l('Cái gì càng lấy bớt đi thì càng to ra?', 'What gets bigger the more you take from it?'),
      [l('Ngọn lửa.', 'A flame.'), false, l('Lửa bớt củi thì tắt chứ.', 'A flame with less wood dies.')],
      [l('Cái hố.', 'A hole.'), true, l('Đúng. Câu nữa.', 'Right. One more.')],
      [l('Cái bóng.', 'A shadow.'), false, l('Bóng thì tôi lấy bớt kiểu gì?', 'How would you take from a shadow?')]),
    q('frames', l('Trên đường tới đây, bạn đã đi qua mấy khung tranh?', 'How many picture frames did you pass on the way here?'),
      [l('Hai.', 'Two.'), false, l('Bạn đi mà không nhìn gì cả.', 'You walked without looking.')],
      [l('Ba.', 'Three.'), true, l('Ba. Bạn có để ý thật.', 'Three. You were paying attention.')],
      [l('Năm.', 'Five.'), false, l('Năm khung đó là cửa sổ đấy.', 'Those were windows.')]),
  ],
  clues: [
    { title: l('Nhật ký', 'Diary'), text: l('“Hộp có bốn số. Tôi chỉ còn nhớ thứ tự: ánh mắt, giấc ngủ, cơn bão, rồi lời hứa.”', '“The box takes four digits. I only remember the order: the gaze, sleep, the storm, then the promise.”') },
    { title: l('Gương', 'Mirror'), text: l('Ánh mắt: “Gương lành rồi, vẫn chỉ {d1} mảnh chịu nhìn lại tôi.”', 'The gaze: “The mirror is whole, yet only {d1} shard will look back.”') },
    { title: l('Gầm giường', 'Under bed'), text: l('Giấc ngủ: “Tôi đếm đến {d2} thì thiếp đi.”', 'Sleep: “I count to {d2} and drift off.”') },
    { title: l('Hộp thiếc', 'Tin box'), text: l('Cơn bão: “Mỗi tiếng sấm tôi khắc một vạch lên bệ cửa sổ. Tối quá thì soi đèn.”', 'The storm: “For every thunderclap I scratched a line on the sill. Use a light.”') },
    { title: l('Bệ cửa', 'The sill'), text: l('Những vạch khắc: {tally}', 'Scratched lines: {tally}') },
    { title: l('Lời hứa', 'Promise'), text: l('Lời hứa, khắc dưới đáy núm: “{d4} lần tôi hứa sẽ tự mở cửa cho mình.”', 'The promise, carved under the dial: “{d4} times I swore I would open the door myself.”') },
  ],
  code: '1843',
  rules: { hintDelay: 40, askEvery: 35, waitFar: 4.5, waitNear: 2.5, bumpCool: 30 },
  anims: {},
  paintings: [1, 2, 3].map((n) => ({ src: '', title: l(`Tác phẩm ${n}`, `Artwork ${n}`), caption: l('', '') })),
  handsUrl: '',
  loadingVideo: '',
  loadingVideoPhone: '',
};

/* ── ghép phần admin đã lưu vào giá trị mặc định ── */
const obj = (v: unknown): Record<string, any> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : {});
const text = (v: unknown, fallback: string) => (typeof v === 'string' && v.trim() ? v.slice(0, 600) : fallback);
const lt = (v: unknown, base: L): L => ({ vi: text(obj(v).vi, base.vi), en: text(obj(v).en, base.en) });
const filled = (v: unknown): v is L => !!(obj(v).vi || obj(v).en);
const num = (v: unknown, fallback: number, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);
/** Chỉ nhận link https hoặc đường dẫn nội bộ. */
export const safeUrl = (v: unknown) => (typeof v === 'string' && /^(https:\/\/|\/(?!\/))[^\s"'<>]+$/.test(v) ? v : '');

function questions(v: unknown, base: Question[]): Question[] {
  if (!Array.isArray(v)) return base;
  const list = v.flatMap((item: any, i): Question[] => {
    const options = (Array.isArray(item?.options) ? item.options : []).filter((o: any) => filled(o?.t)).slice(0, 4)
      .map((o: any) => ({ t: lt(o.t, { vi: o.t.en ?? '', en: o.t.vi ?? '' }), ok: !!o.ok, reply: lt(o.reply, { vi: '…', en: '…' }) }));
    return filled(item?.q) && options.length ? [{ id: text(item.id, `q${i}`), q: lt(item.q, { vi: item.q.en ?? '', en: item.q.vi ?? '' }), options }] : [];
  });
  return list.length ? list : base;
}

export function mergeStory(saved: unknown, base: Story = DEFAULT_STORY): Story {
  const s = obj(saved), rules = obj(s.rules);
  const lines: Story['lines'] = { ...base.lines };
  for (const [key, list] of Object.entries(obj(s.lines))) {
    if (!base.lines[key] || !Array.isArray(list)) continue;
    const kept = list.filter(filled).slice(0, 8).map((v) => lt(v, base.lines[key][0]));
    if (kept.length) lines[key] = kept;
  }
  const anims: Story['anims'] = {};
  for (const slotInfo of ANIM_SLOTS) {
    const a = obj(obj(s.anims)[slotInfo.id]);
    const o: AnimOverride = {};
    if (safeUrl(a.url)) o.url = a.url;
    if (typeof a.clip === 'string' && a.clip) o.clip = a.clip;
    if (typeof a.loop === 'boolean') o.loop = a.loop;
    if (a.layer === 'full' || a.layer === 'upper') o.layer = a.layer;
    if (typeof a.blend === 'number') o.blend = num(a.blend, slotInfo.blend, 0, 2);
    if (typeof a.inPlace === 'boolean') o.inPlace = a.inPlace;
    if (typeof a.eventTime === 'number') o.eventTime = num(a.eventTime, 0, 0, 10);
    if (Object.keys(o).length) anims[slotInfo.id] = o;
  }
  const riddles = questions(s.riddles, base.riddles).filter((r) => r.options.some((o) => o.ok));
  // bản sao riêng: trình chỉnh sửa thẳng vào đối tượng này, không được đụng tới nội dung mặc định
  return structuredClone({
    lines,
    questions: questions(s.questions, base.questions),
    riddles: riddles.length ? riddles : base.riddles,
    clues: base.clues.map((c, i) => ({ title: lt(s.clues?.[i]?.title, c.title), text: lt(s.clues?.[i]?.text, c.text) })),
    code: typeof s.code === 'string' && /^[1-9]{4}$/.test(s.code) ? s.code : base.code,
    rules: {
      hintDelay: num(rules.hintDelay, base.rules.hintDelay, 15, 120),
      askEvery: num(rules.askEvery, base.rules.askEvery, 15, 600),
      waitFar: num(rules.waitFar, base.rules.waitFar, 3, 10),
      waitNear: num(rules.waitNear, base.rules.waitNear, 1.2, 2.8),
      bumpCool: num(rules.bumpCool, base.rules.bumpCool, 5, 600),
    },
    anims,
    paintings: base.paintings.map((p, i) => ({ src: safeUrl(s.paintings?.[i]?.src) || p.src, title: lt(s.paintings?.[i]?.title, p.title), caption: lt(s.paintings?.[i]?.caption, p.caption) })),
    handsUrl: safeUrl(s.handsUrl) || base.handsUrl,
    loadingVideo: safeUrl(s.loadingVideo) || base.loadingVideo,
    loadingVideoPhone: safeUrl(s.loadingVideoPhone) || base.loadingVideoPhone,
  });
}

/** Thay {d1}…{d4} và {tally} trong manh mối bằng con số thật của mật mã. */
export function fillCode(textValue: string, code: string): string {
  return textValue.replace(/\{d([1-4])\}/g, (_, i) => code[+i - 1] ?? '?').replace(/\{tally\}/g, () => 'I'.repeat(Number(code[2]) || 0).split('').join(' '));
}

/** Nhãn cho từng nhóm câu, dùng ở trang admin. */
export const LINE_GROUPS: [string, Record<string, string>][] = [
  ['Mở đầu và hành lang', { wake: 'MC mở mắt', giveHand: 'Trước khi nắm tay kéo', go: 'Bắt đầu kéo', freed: 'Bị giật tay ra', freedWait: 'Nói xong thì đứng đợi', walkedOff: 'Người chơi né, không cho kéo', keepUp: 'Người chơi đi chậm', pic2: 'Ngắm khung tranh thứ hai', pic3: 'Ngắm khung tranh thứ ba', lamp: 'Thấy cây đèn', thisWay: 'Sau khi nhặt đèn', here: 'Tới cửa lớn' }],
  ['Trước cửa phòng', { comeHere: 'Gọi lại gần', askReady: 'Hỏi sẵn sàng', talk1: 'Giải thích 1', talk2: 'Giải thích 2', talk3: 'Giải thích 3', talk4: 'Giải thích 4', askReadyAgain: 'Hỏi lại', good: 'Người chơi đồng ý', comeOn: 'Kéo vào phòng', decline: 'Người chơi không tham gia', putLamp: 'Cửa đóng, đi đặt đèn', lookAround: 'Đặt đèn xong' }],
  ['MC tự nói trong phòng', { mutterMirror: 'Đứng trước gương', mutterBed: 'Ngồi giường', mutterTable: 'Đứng cạnh bàn', mutterWindow: 'Nhìn cửa sổ', excuse: 'Xin đường', farewell: 'Người chơi ra cửa' }],
  ['Bị va và bị chạm', { bump1: 'Va lần 1', bumpBack: 'Va từ sau lưng', bump2: 'Va lần 2', bump3: 'Va lần 3, giận', sorry: 'Được xin lỗi', ignore: 'Đang giận, mặc kệ', touchHead1: 'Xoa đầu lần 1', touchHead2: 'Xoa đầu lần 2', touchShoulder: 'Vỗ vai', touchHand: 'Nắm tay', touchBack: 'Chọc lưng' }],
  ['Đưa đồ và tư thế người chơi', { show_lamp: 'Đưa đèn', show_shard: 'Đưa mảnh gương', show_note: 'Đưa tờ giấy', show_knob: 'Đưa núm số', show_key: 'Đưa chìa', reactCrouch: 'Người chơi cúi', reactLie: 'Người chơi nằm', reactJump: 'Người chơi nhảy', reactBed: 'Người chơi nằm giường' }],
  ['Trò chuyện', { what: 'Được bắt chuyện', whatAnnoyed: 'Bắt chuyện khi đang khó chịu', whatAngry: 'Bắt chuyện khi đang giận', who: 'Trả lời "Bạn là ai?"', where: 'Trả lời "Đây là đâu?"', okay: 'Trả lời "Bạn ổn không?"', askDrop: 'Người chơi bỏ đi giữa chừng', knobWant: 'Hỏi về núm số', knobGive: 'Đưa núm số', knobWrong: 'Trả lời sai câu đố', knobHave: 'Đã đưa rồi' }],
  ['Đồ vật trong phòng', { mirrorHole: 'Gương thiếu mảnh', needLie: 'Gầm giường thấp', tooDark: 'Tối quá', tooHigh: 'Nóc tủ cao', sillDark: 'Bệ cửa tối', boxNoKnob: 'Hộp thiếu núm', lockedNoKey: 'Cửa khóa', lockedHold: 'Chưa cầm chìa' }],
  ['Gợi ý', { hintFollow: 'Đang đi theo', hintWait: 'MC đang đợi', hintDiary: 'Tìm nhật ký', hintLamp: 'Lấy đèn', hintShard: 'Tìm mảnh gương', hintMirror: 'Gắn mảnh gương', hintBed: 'Gầm giường', hintTin: 'Hộp thiếc', hintSill: 'Bệ cửa', hintKnob: 'Xin núm số', hintFit: 'Gắn núm', hintCode: 'Thứ tự mật mã', hintHold: 'Cầm chìa', hintDoor: 'Ra cửa' }],
];

/** Phần khác mặc định của bản đang sửa: đúng thứ được lưu vào `site_settings` khóa `story`. */
export function diffStory(story: Story, base: Story = DEFAULT_STORY): Record<string, unknown> {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const out: Record<string, unknown> = {};
  const lines = Object.fromEntries(Object.entries(story.lines).filter(([key, list]) => !same(list, base.lines[key])));
  if (Object.keys(lines).length) out.lines = lines;
  for (const key of ['questions', 'riddles', 'clues', 'code', 'paintings', 'handsUrl', 'loadingVideo', 'loadingVideoPhone'] as const) if (!same(story[key], base[key])) out[key] = story[key];
  const rules = Object.fromEntries(Object.entries(story.rules).filter(([key, value]) => value !== base.rules[key as keyof Rules]));
  if (Object.keys(rules).length) out.rules = rules;
  if (Object.keys(story.anims).length) out.anims = story.anims;
  return out;
}
