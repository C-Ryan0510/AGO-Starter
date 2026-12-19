# Unity 六職交接包

這份資料讓接手者在沒有 8 GB 素材、沒有 Starter 預覽、沒有前段對話的環境下，先做職業、技能、選點、增益與計時測試。資料來自本機 Starter 與特效研究室。玩家回報和單機試做的規則都需要保留版本，日後可以替換。

## 從哪裡開始

| 想處理的工作 | 開啟檔案 |
|---|---|
| 決定第一個可玩的流程、切職、學習、武器、快捷列與施放順序 | [職業手冊](professions.md) |
| 查任一技能的組號、首級 ID、前置、職業需求、費用與後置 | [六職技能索引](skills.md) |
| 做角色被動、十人隊伍的連續賜福、觸發技、怪物狀態與資源帳 | [效果與狀態](effects.md) |
| 查報錯過的動作、腳底定位、男女差異、音效、取消與驗收順序 | [動畫問題與目測清單](animation-review.md) |
| 匯入 6 職、92 組、696 筆等級資料 | [skills.json](skills.json) 與 [C# 資料類別](SkillCatalog.cs) |

**第一個測試場景只要兩個角色和一個可移動的靶。** 先讓旅人學鼓舞士氣，切劍鬥士後跨職施放，再用忘卻痛覺確認限制會擋。讓治癒師對甲、乙、甲各放威力賜福，驗三次扣款、兩份狀態。最後用夜行者的神行滑步檢查輸入、受擊與落地。這三組測試可以先用幾何圖形和事件紀錄通過，再接原始動作與音效。

建議事件紀錄至少包含角色 ID、目標或落點、地圖 ID、技能組、技能等級列 ID、施放序號、事件名稱、模擬毫秒、扣款前後 SP／OCP、各段結果及到期時刻。保留無效原因，就能分辨冷卻、姿勢鎖、武器限制、地形和資源不足。

## 讀取資料

把同層的 `SkillCatalog.cs` 和 `skills.json` 複製到 Unity 的資料目錄。以下片段供接收 `TextAsset` 的載入方法使用，類別沒有場景、網路、存檔或編輯器相依性。

```csharp
using System;
using System.Linq;
using StarterReference;
using UnityEngine;

public static class CheckBaseJobs
{
    public static void Load(TextAsset asset)
    {
        var data = JsonUtility.FromJson<SkillCatalog>(asset.text);
        if (data == null || data.schemaVersion != 1)
            throw new InvalidOperationException("無法讀取技能資料版本");
        var groups = data.groups.ToDictionary(g => g.groupId);
        var ranks = data.ranks.ToDictionary(r => r.id);
        foreach (var job in data.jobs)
            foreach (var groupId in job.groupIds)
                foreach (var id in groups[groupId].rankIds)
                    if (ranks[id].groupId != groupId)
                        throw new InvalidOperationException("技能組不符 " + id);
        Debug.Log(groups[84].name + " Lv.5 SP " + ranks[12085].spCost);
    }
}
```

此版應印出「神行滑步 Lv.5 SP 30」。若要建 ScriptableObject，建議先保留這份匯入快照，將遊戲調整另放在依組號或等級列 ID 查找的設定。角色身上的當前 SP、剩餘 CD、已學級和 BUFF 到期時刻屬於遊玩狀態，不寫回技能表。

## 欄位和容易誤讀的地方

- **職業**　`jobs` 只含六職。每職的 `groupIds` 保留原來的技能樹順序。`jobNames` 另含限制欄引用的進階或複合職業，只供查名。`excluded` 另記後期任務技能 500、501，沒有混入六職樹。
- **技能組**　`groupId` 串起同招各級、同組冷卻與效果刷新。`jobId` 是本表歸檔職業。`learnJobs` 列學習來源和要求的職業等級。`usableJobs` 才是施放時的職業白名單，空陣列仍需符合學習、裝備和目標條件。盾必須查 `equipment`，僅看 `weaponFamilies` 會漏掉盾擊。
- **技能等級**　`rankIds` 依技能等級排序，元素對應 `ranks[].id`。`prerequisiteId` 是來源列的學習前置，0 代表未填。`previousRankId` 是按同組排序推得的上一級，首級為 0。此版有 170 筆非首級被動沒有填前置。普通逐級學習要另驗上一級，保留明示的其他技能前置。
- **目標與類型**　`targetMode`、`kind` 取自 Starter 基礎表，`previewTarget`、`previewKind` 是載入演示包後的解讀。組 18 團隊在單機轉自身，38 從自身改為鎖定對象，70 走友方施放。被動用 PASSIVE。組 21、22 的 `trigger` 是 block、counter，啟動時只掛狀態。其他組此欄空白。技能的陣營、是否可對寵物使用、攻擊形狀應另外建規則。
- **消耗與空間**　`spCost` 取原 MP，`ocpCost` 取 SP 燈，`hpCost` 保留獨立欄。這三欄未涵蓋金錢、道具或後續扣血。`range` 是資料表格距，0 可表示未填，不能一律當全圖。`area` 是演示包的範圍數值，-1 表示沒有欄位。實際矩形、方向和軸向判定見職業手冊。
- **時間**　`prepareMs`、`bodyMs`、`recoveryMs`、`hitTimes`、`releaseMs` 沿用預覽資料，單位毫秒，部分含小數。`buffMs` 僅含 19 組已有本機規則的友方狀態，0 表未列入。保留 double 精度到排程時。`sceneCount` 是演示包的次數欄，缺值為 -1。時間陣列中的 0 或段數欄不能直接產生傷害，被動也可能有 [0]。
- **演出**　`effectId` 是特效腳本編號，0 表本表未掛主動演示。`nativeAction`、`prepareAction` 是來源引用，空字串表示未填。組 84 的演示改用 W07at00001，組 27 的火焰已依玩家記憶放慢。請依動畫筆記實作覆寫。`physical` 僅是原始分類線索，不能由 false 推出法術必中。

## 資料邊界與重建

這份交接包只有文字、結構化數值和 C# 資料類別。原始圖像、技能腳本、聲音、帳號進度與完整伺服器公式均未附。文件中的 Starter、TUF_Effect_Lab 路徑供有對應專案的人追查。單機目前只能對自己測友方技能。十人連續加持屬 Unity 驗收規格。

持有完整 Starter 本機資源時，在專案根目錄執行 `node tools/export-unity-skills.mjs` 可從 `resources.json` 指向的 core、`player_assets/skill-scenes/scenes.js` 和 `src/ago_buff_rules.js` 重建技能索引與 JSON。執行 `node tools/export-unity-skills.mjs --check` 比對目前檔案。這兩個步驟都不影響遊戲存檔。
