// @ts-nocheck
// Lời thoại và manh mối (Việt / Anh): sửa nội dung ở đây.
import {tr} from './i18n.js';

export const talkLines = () => [
  [tr('Sau cánh cửa này là phòng của tôi. Đúng hơn, là những gì còn lại của nó.', 'Behind this door is my room. Or what is left of it.'), 'point'],
  [tr('Lối ra nằm tận bên trong, và nó đang khóa. Một mình tôi không mở được.', 'The way out is deep inside, and it is locked. I cannot open it alone.'), 'nape'],
  [tr('Trong đó có vài mảnh giấy, một cái hộp, và chắc là một chiếc chìa.', 'In there are a few scraps of paper, a box, and probably a key.'), 'chin'],
  [tr('Nghe đơn giản nhỉ? Tôi cũng từng nghĩ vậy.', 'Sounds simple? I thought so too.'), 'shrug']];
export const TALK_POSES = ['point', 'nape', 'chin', 'shrug'];
export const clues = () => [
  {slot: tr('Nhật ký', 'Diary'), title: tr('Nhật ký', 'Diary'), text: tr('“Tôi chỉ còn nhớ được theo thứ tự này: ánh mắt, rồi giấc ngủ, rồi cơn bão.”', '“I only remember it in this order: the gaze, then sleep, then the storm.”')},
  {slot: tr('Gương', 'Mirror'), title: tr('Mảnh dưới gương', 'Under the mirror'), text: tr('Ánh mắt: “Gương vỡ rồi, chỉ còn 1 mảnh nhìn lại tôi.”', 'The gaze: “The mirror broke. Only 1 shard still looks back.”')},
  {slot: tr('Giường', 'Bed'), title: tr('Mảnh bên giường', 'By the bed'), text: tr('Giấc ngủ: “Tôi đếm đến 8 thì thiếp đi.”', 'Sleep: “I count to 8 and drift off.”')},
  {slot: tr('Cửa sổ', 'Window'), title: tr('Mảnh ở cửa sổ', 'At the window'), text: tr('Cơn bão: “Sấm đánh 4 lần rồi trời im bặt.”', 'The storm: “Thunder struck 4 times, then the sky went silent.”')}];
