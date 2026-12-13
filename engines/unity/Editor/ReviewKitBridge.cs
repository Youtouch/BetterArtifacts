// BetterArtifacts review kit: Unity side.
// Drop this file in any Editor folder. It lets an agent (or you) move values between a Unity project and a review page:
//   1. Tools > Review Kit > Copy Tokens From Selection: the selected asset's or component's fields as one-line tokens,
//      each bound back to its field with ~Assets/...#field.path, ready to paste into review.json.
//   2. ReviewKitBridge.CaptureVariants(...): applies each option's values, renders a camera to PNG, then puts the values back.
//   3. Tools > Review Kit > Apply Feedback From Clipboard: writes the developer's pick ("apply" in the feedback JSON) into
//      the assets, with Undo. Nothing is applied without that menu click or a call from your own code.
// Untested outside the BetterArtifacts repo's docs: check the first apply in a scene you can revert.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using UnityEditor;
using UnityEngine;

public static class ReviewKitBridge
{
    static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

    // ---------- export: fields to tokens ----------

    [MenuItem("Tools/Review Kit/Copy Tokens From Selection")]
    static void CopyTokensMenu()
    {
        var target = Selection.activeObject;
        if (target is GameObject go)
        {
            // a scene object: take its first non-Unity MonoBehaviour, which is usually the one with the tunable values
            target = go.GetComponents<MonoBehaviour>().FirstOrDefault(c => c && !(c.GetType().Namespace ?? "").StartsWith("UnityEngine")) ?? (UnityEngine.Object)go;
        }
        if (!target) { Debug.LogWarning("Review Kit: select an asset or a scene object first."); return; }
        var json = ExportTokens(target);
        EditorGUIUtility.systemCopyBuffer = json;
        Debug.Log($"Review Kit: copied {json.Split('\n').Length - 2} tokens from {target.name}.\n{json}");
    }

    /// The object's visible serialized fields as review kit tokens: { "slot-size": "px 40..140 =56 @Grid ~Assets/UI/Theme.asset#grid.slotSize" }.
    /// Numbers use their [Range] when they have one, else a range around the current value.
    public static string ExportTokens(UnityEngine.Object obj, string prefix = "")
    {
        var so = new SerializedObject(obj);
        var where = SourceOf(obj);
        var field = obj is Component ? obj.GetType().Name + "." : ""; // a scene component: Scene/Path/To/Object#Component.field
        var sb = new StringBuilder("{\n");
        var it = so.GetIterator();
        var enter = true;
        var lines = new List<string>();
        while (it.NextVisible(enter))
        {
            enter = it.propertyType == SerializedPropertyType.Generic && !it.isArray;
            if (it.propertyPath == "m_Script" || it.isArray) continue;
            var spec = SpecFor(obj, it);
            if (spec == null) continue;
            var group = it.depth > 0 ? it.propertyPath.Split('.')[0] : obj.name;
            lines.Add($"  \"{prefix}{Kebab(it.propertyPath)}\": \"{spec} @{Word(Nice(group))} :{Nice(it.name).Replace("\"", "")} ~{where}#{field}{it.propertyPath}\"");
        }
        sb.Append(string.Join(",\n", lines)).Append("\n}");
        return sb.ToString();
    }

    static string SpecFor(UnityEngine.Object obj, SerializedProperty p)
    {
        switch (p.propertyType)
        {
            case SerializedPropertyType.Float:
            {
                var r = RangeOf(obj, p.propertyPath);
                float v = p.floatValue, lo = r?.min ?? Mathf.Min(0, v * 2), hi = r?.max ?? Mathf.Max(1, Mathf.Abs(v) * 3);
                return $"{F(lo)}..{F(hi)}/{F(Step(hi - lo))} ={F(v)}";
            }
            case SerializedPropertyType.Integer:
            {
                var r = RangeOf(obj, p.propertyPath);
                int v = p.intValue;
                return $"{F(r?.min ?? Mathf.Min(0, v * 2))}..{F(r?.max ?? Mathf.Max(10, Mathf.Abs(v) * 3))}/1 ={v}";
            }
            case SerializedPropertyType.Boolean: return $"bool ={(p.boolValue ? "true" : "false")}";
            case SerializedPropertyType.Color: return $"color =#{ColorUtility.ToHtmlStringRGBA(p.colorValue).ToLowerInvariant()}";
            case SerializedPropertyType.Enum:
                // spaces would split the one-line token, so names are written without them; Apply matches them back
                return string.Join("|", p.enumNames.Select(n => n.Replace(" ", ""))) + $" ={p.enumNames[Mathf.Clamp(p.enumValueIndex, 0, p.enumNames.Length - 1)].Replace(" ", "")}";
            case SerializedPropertyType.String: return $"text ={Word(p.stringValue)}";
            default: return null; // vectors, references, curves: describe them in the page instead
        }
    }

    // ---------- capture: one picture per option ----------

    /// For each option: apply its values ({ src: value }), render the camera to captures/<id>.png, then restore every value.
    /// Screen Space Overlay canvases are not seen by cameras: switch the canvas to Screen Space - Camera while capturing.
    public static void CaptureVariants(Camera cam, string outDir, IDictionary<string, IDictionary<string, string>> options, int width = 1280, int height = 720)
    {
        Directory.CreateDirectory(outDir);
        foreach (var kv in options)
        {
            var undo = Apply(kv.Value, record: false);
            try { Capture(cam, Path.Combine(outDir, kv.Key + ".png"), width, height); }
            finally { Apply(undo, record: false); }
        }
        AssetDatabase.Refresh();
    }

    public static void Capture(Camera cam, string file, int width = 1280, int height = 720)
    {
        var rt = new RenderTexture(width, height, 24);
        var prev = cam.targetTexture;
        cam.targetTexture = rt;
        cam.Render();
        RenderTexture.active = rt;
        var tex = new Texture2D(width, height, TextureFormat.RGB24, false);
        tex.ReadPixels(new Rect(0, 0, width, height), 0, 0);
        tex.Apply();
        cam.targetTexture = prev;
        RenderTexture.active = null;
        File.WriteAllBytes(file, tex.EncodeToPNG());
        UnityEngine.Object.DestroyImmediate(tex);
        UnityEngine.Object.DestroyImmediate(rt);
    }

    // ---------- apply: the developer's pick back into the project ----------

    [Serializable] class Item { public string token; public string value; public string src; }
    [Serializable] class ApplyBlock { public string option; public Item[] set; }
    [Serializable] class Feedback { public string review; public ApplyBlock apply; }

    [MenuItem("Tools/Review Kit/Apply Feedback From Clipboard")]
    static void ApplyClipboardMenu() => ApplyFeedback(EditorGUIUtility.systemCopyBuffer);

    /// Reads a feedback document (the JSON the review page saves) and writes its "apply" values into the assets, with Undo.
    public static void ApplyFeedback(string feedbackJson)
    {
        Feedback fb;
        try { fb = JsonUtility.FromJson<Feedback>(feedbackJson); } catch (Exception e) { Debug.LogError("Review Kit: not a feedback JSON: " + e.Message); return; }
        if (fb?.apply?.set == null || fb.apply.set.Length == 0) { Debug.Log("Review Kit: this feedback has no pick with values to apply."); return; }
        var values = new Dictionary<string, string>();
        foreach (var i in fb.apply.set)
        {
            if (string.IsNullOrEmpty(i.src)) Debug.Log($"Review Kit: {i.token} = {i.value} has no ~src, so it is left for you or the agent.");
            else values[i.src] = i.value;
        }
        Apply(values, record: true);
        AssetDatabase.SaveAssets();
        Debug.Log($"Review Kit: applied option \"{fb.apply.option}\" of {fb.review}: {values.Count} values.");
    }

    /// Sets "Assets/X.asset#path.to.field" (or "Scene/Root/Child#Component.field" for a scene object) to each value.
    /// Returns the old values, so a capture can put them back.
    public static Dictionary<string, string> Apply(IDictionary<string, string> values, bool record)
    {
        var old = new Dictionary<string, string>();
        foreach (var kv in values)
        {
            var hash = kv.Key.IndexOf('#');
            if (hash < 0) { Debug.LogWarning($"Review Kit: \"{kv.Key}\" has no #field."); continue; }
            var (obj, path) = Resolve(kv.Key.Substring(0, hash), kv.Key.Substring(hash + 1));
            if (!obj) { Debug.LogWarning($"Review Kit: no asset or object at \"{kv.Key}\"."); continue; }
            var so = new SerializedObject(obj);
            var p = so.FindProperty(path) ?? FindLoose(so, path);
            if (p == null) { Debug.LogWarning($"Review Kit: {obj.name} has no field \"{path}\"."); continue; }
            old[kv.Key] = Read(p);
            if (record) Undo.RecordObject(obj, "Apply review feedback");
            if (!Write(p, kv.Value)) { Debug.LogWarning($"Review Kit: could not set {kv.Key} to \"{kv.Value}\"."); continue; }
            if (record) so.ApplyModifiedProperties(); else so.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(obj);
        }
        return old;
    }

    static (UnityEngine.Object, string) Resolve(string where, string path)
    {
        if (where.StartsWith("Assets/") || where.StartsWith("Packages/")) return (AssetDatabase.LoadMainAssetAtPath(where), path);
        // a scene object: "Scene/HUD/Health#HealthBar.fillColor" names the GameObject, then Component.field
        var go = GameObject.Find("/" + where.Substring(where.IndexOf('/') + 1));
        if (!go) return (null, path);
        var dot = path.IndexOf('.');
        var comp = dot > 0 ? go.GetComponent(path.Substring(0, dot)) : null;
        return comp ? (comp, path.Substring(dot + 1)) : ((UnityEngine.Object)go, path);
    }

    // "flame.sizeEnd" also finds "flame.m_SizeEnd" or "Flame.size_end": names are matched without case, m_ or _.
    static SerializedProperty FindLoose(SerializedObject so, string path)
    {
        string Norm(string s) => s.Replace("m_", "").Replace("_", "").Replace("-", "").ToLowerInvariant();
        var want = Norm(path);
        var it = so.GetIterator();
        while (it.Next(true)) if (Norm(it.propertyPath) == want) return it.Copy();
        return null;
    }

    static string Read(SerializedProperty p)
    {
        switch (p.propertyType)
        {
            case SerializedPropertyType.Float: return F(p.floatValue);
            case SerializedPropertyType.Integer: return p.intValue.ToString(Inv);
            case SerializedPropertyType.Boolean: return p.boolValue ? "true" : "false";
            case SerializedPropertyType.Color: return "#" + ColorUtility.ToHtmlStringRGBA(p.colorValue);
            case SerializedPropertyType.Enum: return p.enumNames[Mathf.Clamp(p.enumValueIndex, 0, p.enumNames.Length - 1)];
            case SerializedPropertyType.String: return p.stringValue;
            default: return "";
        }
    }

    static bool Write(SerializedProperty p, string v)
    {
        switch (p.propertyType)
        {
            case SerializedPropertyType.Float: if (!float.TryParse(v, NumberStyles.Float, Inv, out var f)) return false; p.floatValue = f; return true;
            case SerializedPropertyType.Integer: if (!float.TryParse(v, NumberStyles.Float, Inv, out var i)) return false; p.intValue = Mathf.RoundToInt(i); return true;
            case SerializedPropertyType.Boolean: p.boolValue = v == "true" || v == "1"; return true;
            case SerializedPropertyType.Color: if (!ColorUtility.TryParseHtmlString(v, out var c)) return false; p.colorValue = c; return true;
            case SerializedPropertyType.Enum:
            {
                var idx = Array.FindIndex(p.enumNames, n => string.Equals(n.Replace(" ", ""), v.Replace(" ", ""), StringComparison.OrdinalIgnoreCase));
                if (idx < 0) return false;
                p.enumValueIndex = idx; return true;
            }
            case SerializedPropertyType.String: p.stringValue = v; return true;
            default: return false;
        }
    }

    // ---------- helpers ----------

    static string SourceOf(UnityEngine.Object obj)
    {
        var path = AssetDatabase.GetAssetPath(obj);
        if (!string.IsNullOrEmpty(path)) return path;
        if (obj is Component c) return "Scene" + PathOf(c.transform);
        if (obj is GameObject g) return "Scene" + PathOf(g.transform);
        return obj.name;
    }
    static string PathOf(Transform t) => t.parent ? PathOf(t.parent) + "/" + t.name : "/" + t.name;

    static RangeAttribute RangeOf(UnityEngine.Object obj, string propertyPath)
    {
        var type = obj.GetType();
        FieldInfo fi = null;
        foreach (var part in propertyPath.Split('.'))
        {
            fi = null;
            for (var t = type; t != null && fi == null; t = t.BaseType)
                fi = t.GetField(part, BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic);
            if (fi == null) return null;
            type = fi.FieldType;
        }
        return fi?.GetCustomAttribute<RangeAttribute>();
    }

    static string F(float v) => Math.Round(v, 4).ToString(Inv);
    static float Step(float span) => span <= 2 ? 0.01f : span <= 20 ? 0.1f : 1f;
    static string Kebab(string path) => System.Text.RegularExpressions.Regex.Replace(path.Replace("m_", "").Replace('.', '-'), "([a-z0-9])([A-Z])", "$1-$2").ToLowerInvariant();
    static string Nice(string s) => ObjectNames.NicifyVariableName(s);
    static string Word(string s) => (s ?? "").Replace(' ', '_').Replace("\"", "");
}
