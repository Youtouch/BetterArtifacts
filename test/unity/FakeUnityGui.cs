// The stand-in for the parts of Unity's immediate-mode GUI that ReviewNotesWindow.cs uses. Names, namespaces and signatures
// are Unity's (github.com/Unity-Technologies/UnityCsReference, 2021.3). Nothing is drawn: a test presses a button by its
// text, types into a field by its label or its text, and reads what the window said (the class Gui below).
using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

/// test: the person in front of the window
public static class Gui
{
    public static string press;                                                     // the button, toggle or tab to press
    public static readonly Dictionary<string, object> type = new Dictionary<string, object>(); // label (or the text now in it) -> what to put in it
    public static readonly List<string> said = new List<string>();                   // every text on the window, in order
    public static int depth;                                                         // open groups: 0 when every Begin has its End
    static bool off;
    public static void Disabled(bool d) => off = d;
    internal static bool Pressed(string text) { said.Add((off ? "(off) " : "") + "[" + text + "]"); if (off || press == null || !text.StartsWith(press)) return false; press = null; return true; }
    internal static T Typed<T>(string label, T now) { said.Add($"{label}: {now}"); if (!type.TryGetValue(label != "" ? label : now?.ToString() ?? "", out var v)) return now; type.Remove(label != "" ? label : now?.ToString() ?? ""); return (T)v; }
}

namespace UnityEngine
{
    public class GUIContent
    {
        public string text { get; set; } public string tooltip { get; set; }
        public GUIContent(string text) { this.text = text; }
        public GUIContent(string text, string tooltip) { this.text = text; this.tooltip = tooltip; }
    }
    public sealed class GUIStyle { public static GUIStyle none { get; } = new GUIStyle(); }
    public sealed class GUILayoutOption { }
    public enum EventType { MouseUp = 1, Repaint = 7, Layout = 8, DragUpdated = 9, DragPerform = 10 }
    public sealed class Event { public static Event current { get; set; } = new Event(); public EventType type { get; set; } = EventType.Repaint; public void Use() { } }
    public class GUI
    {
        public static Color color { get; set; } = Color.white;
        public static void FocusControl(string name) { }
    }
    public class GUILayout
    {
        public static bool Button(string text, params GUILayoutOption[] options) => Gui.Pressed(text);
        public static bool Button(GUIContent content, params GUILayoutOption[] options) => Gui.Pressed(content.text);
        public static bool Button(GUIContent content, GUIStyle style, params GUILayoutOption[] options) => Gui.Pressed(content.text);
        public static int Toolbar(int selected, string[] texts, params GUILayoutOption[] options) { for (var i = 0; i < texts.Length; i++) if (Gui.Pressed(texts[i])) return i; return selected; }
        public static bool Toggle(bool value, GUIContent content, params GUILayoutOption[] options) { Gui.said.Add(value ? "(x)" : "( )"); return value; }
        public static void Label(Texture image, params GUILayoutOption[] options) => Gui.said.Add("(picture)");
        public static GUILayoutOption Width(float width) => null;
        public static GUILayoutOption Height(float height) => null;
        public static GUILayoutOption ExpandHeight(bool expand) => null;
    }
    public static class ScreenCapture { public static string asked; public static void CaptureScreenshot(string filename) => asked = filename; }
}

namespace UnityEditor
{
    public class EditorWindow : ScriptableObject
    {
        public Vector2 minSize { get; set; }
        public static T GetWindow<T>(string title) where T : EditorWindow { var t = typeof(T); return (T)Activator.CreateInstance(t); }
        public void Show() { }
        public void Repaint() { }
    }
    public sealed class EditorStyles
    {
        public static GUIStyle label { get; } = new GUIStyle();
        public static GUIStyle boldLabel => label;
        public static GUIStyle helpBox => label;
        public static GUIStyle wordWrappedLabel => label;
        public static GUIStyle wordWrappedMiniLabel => label;
    }
    public sealed class EditorGUILayout
    {
        public static void Space() { }
        public static void LabelField(string label, GUIStyle style, params GUILayoutOption[] options) => Gui.said.Add(label);
        public static void LabelField(GUIContent label, GUIStyle style, params GUILayoutOption[] options) => Gui.said.Add(label.text);
        public static bool ToggleLeft(string label, bool value, params GUILayoutOption[] options) => Gui.Typed(label, value);
        public static string TextField(string text, params GUILayoutOption[] options) => Gui.Typed("", text);
        public static string TextField(GUIContent label, string text, params GUILayoutOption[] options) => Gui.Typed(label.text, text);
        public static int IntField(string label, int value, params GUILayoutOption[] options) => Gui.Typed(label, value);
        public static int Popup(int selectedIndex, string[] displayedOptions, params GUILayoutOption[] options) => Array.IndexOf(displayedOptions, Gui.Typed("", displayedOptions[selectedIndex]));
        public static Rect BeginHorizontal(params GUILayoutOption[] options) { Gui.depth++; return default; }
        public static Rect BeginHorizontal(GUIStyle style, params GUILayoutOption[] options) { Gui.depth++; return default; }
        public static void EndHorizontal() => Gui.depth--;
        public static Vector2 BeginScrollView(Vector2 scrollPosition, params GUILayoutOption[] options) { Gui.depth++; return scrollPosition; }
        public static void EndScrollView() => Gui.depth--;
    }
    public sealed class EditorGUI
    {
        public static void BeginDisabledGroup(bool disabled) { Gui.depth++; Gui.Disabled(disabled); }
        public static void EndDisabledGroup() { Gui.depth--; Gui.Disabled(false); }
    }
    public enum DragAndDropVisualMode { None = 0, Copy = 1 }
    public class DragAndDrop
    {
        public static string[] paths { get; set; } = new string[0];
        public static DragAndDropVisualMode visualMode { get; set; }
        public static void AcceptDrag() { }
    }
    public class SceneView : EditorWindow
    {
        public static SceneView lastActiveSceneView { get; set; }
        public Camera camera { get; set; }
        public int framed; // test
        public bool FrameSelected() { framed++; return true; }
    }
    public sealed class Handles { public static Vector2 GetMainGameViewSize() => new Vector2(1280, 720); }
}

namespace UnityEditor.PackageManager
{
    public class PackageInfo
    {
        public static PackageInfo package; // test
        public string resolvedPath { get; set; }
        public static PackageInfo FindForAssembly(System.Reflection.Assembly assembly) => package;
    }
}

namespace UnityEditor.SceneManagement
{
    public sealed class PrefabStage { public GameObject prefabContentsRoot { get; set; } }
    public static class PrefabStageUtility
    {
        public static string opened; // test
        public static PrefabStage OpenPrefab(string prefabAssetPath) { opened = prefabAssetPath; return new PrefabStage { prefabContentsRoot = (GameObject)AssetDatabase.LoadMainAssetAtPath(prefabAssetPath) }; }
    }
}
