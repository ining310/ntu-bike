"""產生測試用的虛構姓名（不重複）。

使用獨立的亂數產生器與固定種子，不影響產生器其他資料的隨機序列，結果可重現。
姓氏與名字用字皆為常見用字，隨機組合，不對應任何真實人物。
"""
import random

SURNAMES = list("王李張劉陳楊黃趙吳周徐孫馬朱胡林郭何高羅鄭梁謝宋唐許韓馮鄧曹彭曾蕭田董袁潘蔡蔣余杜葉程魏蘇呂丁任沈姚盧姜崔鍾譚陸汪范金石廖賈夏韋")
GIVEN = list("思宇家佳怡宜庭婷雅涵欣潔穎芸玟琪萱柔安心嘉文翔勳彥哲軒睿浩宏凱廷柏皓承霖冠志豪俊傑偉明智恩晴禾瑜儀筠昕蓉薇瑄妍如珊琳楷霆宸韋騰皇紹奕均維澤博凡恆宥宣祐翊敬鴻銘楠達緯聰儒鈞煜昊瑋崴祥瑞岳霈翰碩弘佑昱呈弈琮晟泰凌宗城瀚棋澄燁修豫典崇君賢禎穆騏鵬振芷妮敏琇瑩璇蕙慧玲琬菲婕嫻雯芬萍璟筑苡佩姍倩彤蓁涓靜盈絜翎渝媛霓倚薰蘭姿羚蔓妡姵彧湘淳琦蕾婉晨曦夢葳妙宛澐予")


def make_names(count: int, reserved=(), seed: int = 20261214) -> list[str]:
    """回傳 count 個互不重複的姓名，並避開 reserved 內的姓名。"""
    rng = random.Random(seed)
    used = set(reserved)
    names = []
    while len(names) < count:
        given_len = 2 if rng.random() < 0.85 else 1  # 多數為三字姓名，少數兩字
        name = rng.choice(SURNAMES) + "".join(rng.choice(GIVEN) for _ in range(given_len))
        if name not in used:
            used.add(name)
            names.append(name)
    return names
