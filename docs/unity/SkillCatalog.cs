// Plain data only. Keep the original field names in skills.json.
// Unity example: JsonUtility.FromJson<StarterReference.SkillCatalog>(textAsset.text)
using System;

namespace StarterReference
{
    [Serializable]
    public sealed class SkillCatalog
    {
        public int schemaVersion;
        public string bundle;
        public BaseJob[] jobs;
        public JobName[] jobNames;
        public SkillGroup[] groups;
        public SkillRank[] ranks;
        public ExcludedSkill[] excluded;
    }

    [Serializable]
    public sealed class BaseJob
    {
        public int id, maxLevel;
        public string name, primaryFamily;
        public int[] groupIds;
    }

    [Serializable]
    public sealed class JobName
    {
        public int id;
        public string name;
    }

    [Serializable]
    public sealed class LearnJob
    {
        public int jobId, jobLevel;
    }

    [Serializable]
    public sealed class SkillGroup
    {
        public int groupId, jobId, effectId;
        public string name, targetMode, previewTarget, kind, previewKind, trigger;
        public bool passive;
        public LearnJob[] learnJobs;
        public int[] usableJobs, rankIds;
        public string[] equipment, weaponFamilies;
    }

    [Serializable]
    public sealed class SkillRank
    {
        public int id, groupId, rank, prerequisiteId, previousRankId;
        public int spCost, ocpCost, hpCost, range, area, sceneCount;
        public double prepareMs, bodyMs, recoveryMs, buffMs;
        public double[] hitTimes, releaseMs;
        public string nativeAction, prepareAction;
        public bool physical;
    }

    [Serializable]
    public sealed class ExcludedSkill
    {
        public int groupId, skillId;
        public string name;
    }
}
