// Runs engines/unity/Editor/ReviewKitBridge.cs against the stand-in for Unity in FakeUnity.cs:
//   dotnet run --project test/unity
// It compiles the bridge as C# 9 (what Unity 2021.3 compiles), then checks what an agent relies on: the JSON reader
// and writer, export of an asset's and a scene object's fields as tokens, apply from the digest's APPLY line and
// from the feedback JSON (asked first, one undo step, saved), loose field names, capture putting every value back,
// the inbox answering a command, and batch mode. Exit code 1 on the first failure, with what was expected.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using Debug = UnityEngine.Debug;

public enum HudMode { Compact, Wide, Big_Corners }

[Serializable]
public class GridSettings
{
    [Range(40, 140)] public float slotSize = 56;
    public int columns = 6;
    [SerializeField] float m_Gap = 4;
    public float Gap => m_Gap;
}

public class InventoryTheme : ScriptableObject
{
    public GridSettings grid = new GridSettings();
    public Color accent = new Color(1f, 0.62f, 0.28f);
    public bool showNames = true;
    public HudMode mode = HudMode.Compact;
    public string title = "My Bag";
    public Vector3 offset;
    public List<int> slots = new List<int>();
    [NonSerialized] public float runtimeOnly;
    [HideInInspector] public float hidden;
}

public class InventoryView : MonoBehaviour
{
    public float fadeTime = 0.25f;
    public int rows = 4;
}

public static class BridgeTests
{
    static int checks;
    static void Ok(bool cond, string what) { checks++; if (!cond) throw new Exception("FAILED: " + what); }
    static void Eq(object want, object got, string what) { checks++; if (!Equals(want, got)) throw new Exception($"FAILED: {what}\n  want: {want}\n  got:  {got}"); }
    static Dictionary<string, object> Run(string json, bool interactive = false) => ReviewKitBridge.RunCommand(json, interactive);
    static bool Good(Dictionary<string, object> r) => r.TryGetValue("ok", out var ok) && ok is bool b && b;

    static string root;
    static InventoryTheme theme;
    static InventoryView view;
    static GameObject panel;

    static void Setup()
    {
        root = Path.Combine(Path.GetTempPath(), "ba-unity-" + Guid.NewGuid().ToString("N").Substring(0, 8));
        Directory.CreateDirectory(Path.Combine(root, "Assets"));
        Application.dataPath = Path.Combine(root, "Assets");
        theme = ScriptableObject.CreateInstance<InventoryTheme>();
        theme.name = "Theme";
        AssetDatabase.Assets["Assets/UI/Theme.asset"] = theme;
        var canvas = new GameObject("Canvas");
        var cv = canvas.AddComponent<Canvas>();
        cv.renderMode = RenderMode.ScreenSpaceOverlay;
        Resources.Loaded.Add(cv);
        panel = new GameObject("Inventory Panel");
        panel.transform.parent = canvas.transform;
        panel.AddMissingScript();
        view = panel.AddComponent<InventoryView>();
        var camGo = new GameObject("Main Camera");
        var cam = camGo.AddComponent<Camera>();
        cam.onRender = () => $"slot {theme.grid.slotSize} accent {ColorUtility.ToHtmlStringRGB(theme.accent)} overlay {cv.renderMode}";
        Camera.main = cam;
        SceneManager.AddScene("Assets/Scenes/Camp.unity", canvas, camGo);
    }

    public static int Main(string[] args)
    {
        Application.isBatchMode = args.Contains("-reviewCommand"); // before the bridge's static constructor runs
        Setup();
        if (Application.isBatchMode)
        {
            ReviewKitBridge.RunFromCommandLine();
            return EditorApplication.exitCode ?? 99;
        }
        int notes;
        try
        {
            JsonReaderAndWriter();
            Export();
            ApplyFromDigest();
            ApplyFromFeedbackJson();
            Capture();
            Inbox();
            Batch();
            notes = NotesTests.Run();
        }
        catch (Exception e)
        {
            Console.Error.WriteLine((e.InnerException ?? e).Message);
            Console.Error.WriteLine(string.Join("\n", Debug.Logged.TakeLast(8)));
            return 1;
        }
        Console.WriteLine($"bridge ok: {checks} checks");
        Console.WriteLine($"notes ok: {notes} checks");
        return 0;
    }

    static void JsonReaderAndWriter()
    {
        var text = "{\"a\":[1,2.5,-3e2,true,false,null,\"x\\u00e9\\\"\\\\\\n\"],\"b\":{},\"c\":[]}";
        var v = ReviewKitBridge.Json.Parse(text) as Dictionary<string, object>;
        var a = (List<object>)v["a"];
        Eq(7, a.Count, "array length");
        Eq(-300.0, a[2], "exponent");
        Eq("xé\"\\\n", a[6], "escapes");
        var back = ReviewKitBridge.Json.Write(v);
        Eq(back, ReviewKitBridge.Json.Write(ReviewKitBridge.Json.Parse(back)), "write, read, write gives the same text");
        Eq(false, Good(Run("{\"cmd\":")), "a broken command is refused");
        Eq(false, Good(Run("[1]")), "a command must be an object");
        var unknown = Run("{\"cmd\":\"dance\"}");
        Ok(!Good(unknown) && ((string)unknown["error"]).Contains("ping, export, capture or apply"), "an unknown command lists the known ones");
        var pong = Run("{\"cmd\":\"ping\"}");
        Ok(Good(pong) && (string)pong["summary"] == "pong" && (string)pong["scene"] == "Assets/Scenes/Camp.unity", "ping answers with the open scene");
    }

    static void Export()
    {
        var map = ReviewKitBridge.ExportTokenMap(theme, "", null, new List<string>());
        Eq("40..140/1 =56 @Grid :Slot Size ~Assets/UI/Theme.asset#grid.slotSize", map.GetValueOrDefault("grid-slot-size"), "a float with [Range]");
        Eq("0..18/1 =6 @Grid :Columns ~Assets/UI/Theme.asset#grid.columns", map.GetValueOrDefault("grid-columns"), "an int without a range");
        Ok(map.ContainsKey("grid-gap") && map["grid-gap"].EndsWith("#grid.m_Gap"), "a private [SerializeField] field, m_ left out of the name");
        Eq("color =#ff9e47 @Theme :Accent ~Assets/UI/Theme.asset#accent", map.GetValueOrDefault("accent"), "a color");
        Eq("bool =true @Theme :Show Names ~Assets/UI/Theme.asset#showNames", map.GetValueOrDefault("show-names"), "a bool");
        Eq("Compact|Wide|Big_Corners =Compact @Theme :Mode ~Assets/UI/Theme.asset#mode", map.GetValueOrDefault("mode"), "an enum");
        Eq("text =My_Bag @Theme :Title ~Assets/UI/Theme.asset#title", map.GetValueOrDefault("title"), "text, spaces as _");
        foreach (var k in new[] { "offset", "slots", "runtime-only", "hidden", "script" }) Ok(!map.ContainsKey(k), $"{k} is not a token");

        var r = Run("{\"cmd\":\"export\",\"target\":\"Assets/UI/Theme.asset\",\"fields\":[\"grid.slotSize\",\"Accent\",\"nope\"]}");
        Ok(Good(r), "export by command");
        Eq(2, ((Dictionary<string, object>)r["tokens"]).Count, "only the fields asked for");
        Ok(((List<object>)r["warnings"]).Cast<string>().Any(w => w.Contains("\"nope\"")), "a field that isn't there is named");

        var s = Run("{\"cmd\":\"export\",\"target\":\"Scene/Canvas/Inventory Panel\"}");
        Ok(Good(s), "export a scene object: " + (s.GetValueOrDefault("error") ?? ""));
        var st = (Dictionary<string, object>)s["tokens"];
        Eq("0..1/0.01 =0.25 @Inventory_Panel :Fade Time ~Scene/Canvas/Inventory%20Panel#InventoryView.fadeTime", st.GetValueOrDefault("fade-time"), "a scene object's path, its space written %20, past a missing script");
        Ok(!Good(Run("{\"cmd\":\"export\",\"target\":\"Assets/Nope.asset\"}")), "a missing asset is refused");
        Ok(!Good(Run("{\"cmd\":\"export\",\"target\":\"Scene/Canvas/Nope\"}")), "a missing scene object is refused");
    }

    static void ApplyFromDigest()
    {
        var digest = "REVIEW inventory r1: Inventory screen\nPICK c \"Big corners\"\n" +
            "APPLY c: Assets/UI/Theme.asset#grid.slotSize=72; #accent=#00ff88; #mode=BigCorners; #title=Hello World; #showNames=false; " +
            "Scene/Canvas/Inventory%20Panel#InventoryView.rows=5; spacing=12\n";
        EditorUtility.answer = (t, m) => false;
        var no = Run("{\"cmd\":\"apply\",\"feedback\":" + ReviewKitBridge.Json.Quote(digest) + "}", interactive: true);
        Ok(!Good(no) && ((string)no["error"]).Contains("cancelled"), "the developer can say no in the editor");
        Eq(56f, theme.grid.slotSize, "nothing changed after a no");
        Ok(EditorUtility.Asked.Last().Contains("Theme#grid.slotSize = 72"), "the question lists the values by asset name");

        EditorUtility.answer = (t, m) => true;
        var r = Run("{\"cmd\":\"apply\",\"feedback\":" + ReviewKitBridge.Json.Quote(digest) + "}", interactive: true);
        Ok(Good(r), "apply from the digest: " + (r.GetValueOrDefault("error") ?? ""));
        Eq(72f, theme.grid.slotSize, "float");
        Eq("00FF88", ColorUtility.ToHtmlStringRGB(theme.accent), "color");
        Eq(HudMode.Big_Corners, theme.mode, "enum written without its _");
        Eq("Hello World", theme.title, "text");
        Eq(false, theme.showNames, "bool");
        Eq(5, view.rows, "a scene object's field, its path with %20");
        Eq(6, ((List<object>)r["applied"]).Count, "six values applied");
        Ok(((List<object>)r["withoutPath"]).Contains("spacing=12"), "a value with no ~path is handed back");
        Ok(Undo.Groups.Last() == "Apply review inventory option c", "one named undo step");
        Ok(AssetDatabase.saves > 0 && EditorUtility.Dirty.Contains(theme), "the asset is marked dirty and saved");
        Ok(SceneManager.GetActiveScene().isDirty && ((string)r["summary"]).Contains("unsaved changes"), "the scene is marked dirty, and the summary says to save it");
    }

    static void ApplyFromFeedbackJson()
    {
        var fb = "{\"review\":\"inventory\",\"pick\":\"b\",\"apply\":{\"option\":\"b\",\"set\":[" +
                 "{\"token\":\"cols-old\",\"value\":\"7\",\"src\":\"Assets/UI/Theme.asset#grid.columns\"}," +
                 "{\"token\":\"cols\",\"value\":\"8\",\"src\":\"Assets/UI/Theme.asset#grid.columns\"}," +
                 "{\"token\":\"gap\",\"value\":\"6.5\",\"src\":\"Assets/UI/Theme.asset#Grid.Gap\"}," +
                 "{\"token\":\"nope\",\"value\":\"1\",\"src\":\"Assets/UI/Theme.asset#grid.nope\"}," +
                 "{\"token\":\"bad\",\"value\":\"maybe\",\"src\":\"Assets/UI/Theme.asset#showNames\"}]}}";
        var r = Run("{\"cmd\":\"apply\",\"feedback\":" + fb + "}");
        Ok(Good(r), "apply from the feedback JSON object: " + (r.GetValueOrDefault("error") ?? ""));
        Eq(8, theme.grid.columns, "an int given as text");
        Ok(((List<object>)r["twice"]).Cast<string>().Single() == "Theme#grid.columns (7 then 8)" && ((string)r["summary"]).Contains("Two values for one field"), "two values for one field: the later one is written, and the result names both");
        Eq(6.5f, theme.grid.Gap, "a loose name finds m_Gap");
        Ok(((List<object>)r["skipped"]).Cast<string>().Any(s => s.Contains("could not set Theme#showNames")), "a value of the wrong kind is skipped and named");
        Ok(((List<object>)r["skipped"]).Cast<string>().Any(s => s.Contains("\"grid.nope\"")), "a field that isn't there is skipped by name");
        var path = Path.Combine(root, "ReviewKit", "fb.json");
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        File.WriteAllText(path, "{\"review\":\"inventory\",\"pick\":null,\"options\":{}}");
        var none = Run("{\"cmd\":\"apply\",\"file\":\"ReviewKit/fb.json\"}");
        Ok(!Good(none) && ((string)none["error"]).Contains("hasn't picked"), "no pick yet: says so");
        Ok(!Good(Run("{\"cmd\":\"apply\",\"file\":\"ReviewKit/none.json\"}")), "a missing file is refused");
    }

    static void Capture()
    {
        var outDir = "ReviewKit/captures";
        var r = Run("{\"cmd\":\"capture\",\"camera\":\"Main Camera\",\"out\":\"" + outDir + "\",\"width\":64,\"height\":36,\"options\":{" +
                    "\"today\":{},\"a\":{\"Assets/UI/Theme.asset#grid.slotSize\":100,\"Assets/UI/Theme.asset#accent\":\"#ff0000\"}}}");
        Ok(Good(r), "capture: " + (r.GetValueOrDefault("error") ?? ""));
        var files = ((List<object>)r["files"]).Cast<string>().ToList();
        Eq(2, files.Count, "one picture per option");
        string Pic(string f) => System.Text.Encoding.UTF8.GetString(File.ReadAllBytes(f).Skip(8).ToArray());
        Ok(Pic(files[0]).Contains("slot 72") && Pic(files[1]).Contains("slot 100 accent FF0000"), "each picture shows its option's values: " + Pic(files[0]) + " / " + Pic(files[1]));
        Ok(Pic(files[1]).Contains("overlay ScreenSpaceCamera"), "an overlay canvas is switched so the camera sees it");
        Eq(72f, theme.grid.slotSize, "the value is put back after the capture");
        Eq(RenderMode.ScreenSpaceOverlay, Resources.FindObjectsOfTypeAll<Canvas>()[0].renderMode, "the canvas is put back");
        Ok(!Good(Run("{\"cmd\":\"capture\",\"camera\":\"Nope\",\"options\":{\"today\":{}}}")), "a missing camera is refused");
        Ok(!Good(Run("{\"cmd\":\"capture\",\"options\":{\"to day\":{}}}")), "an option id with a space is refused");
    }

    static void Inbox()
    {
        var inbox = Path.Combine(root, "ReviewKit", "inbox");
        Directory.CreateDirectory(inbox);
        File.WriteAllText(Path.Combine(inbox, "ping.json"), "{\"cmd\":\"ping\"}");
        Ok(EditorApplication.update != null, "the bridge listens to the editor's update when the editor is open");
        EditorApplication.timeSinceStartup = 100;
        EditorApplication.update();
        var answer = Path.Combine(root, "ReviewKit", "outbox", "ping.json");
        Ok(File.Exists(answer), "the answer is in the outbox");
        Ok(File.ReadAllText(answer).Contains("\"pong\""), "and it is pong");
        Ok(!File.Exists(Path.Combine(inbox, "ping.json")), "the command is taken out of the inbox");
    }

    static void Batch()
    {
        var cmd = Path.Combine(root, "ReviewKit", "cmd.json");
        File.WriteAllText(cmd, "{\"cmd\":\"export\",\"target\":\"Assets/UI/Theme.asset\",\"fields\":[\"grid.columns\"]}");
        var result = Path.Combine(root, "ReviewKit", "result.json");
        var self = Environment.ProcessPath;
        var psi = new ProcessStartInfo(self) { UseShellExecute = false, RedirectStandardOutput = true };
        if (Path.GetFileNameWithoutExtension(self) == "dotnet") psi.ArgumentList.Add(typeof(BridgeTests).Assembly.Location);
        foreach (var a in new[] { "-reviewCommand", cmd, "-reviewResult", result }) psi.ArgumentList.Add(a);
        using var p = Process.Start(psi);
        var said = p.StandardOutput.ReadToEnd();
        p.WaitForExit();
        Eq(0, p.ExitCode, "batch mode exits 0 on success (" + said.Trim() + ")");
        Ok(File.ReadAllText(result).Contains("grid-columns"), "batch mode writes the result file");
    }
}
