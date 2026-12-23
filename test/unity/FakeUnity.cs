// A small stand-in for the parts of Unity's API that engines/unity/Editor uses (the window's drawing is in
// FakeUnityGui.cs), so the bridge compiles with the plain .NET SDK and its logic runs in a test (test/unity/BridgeTests.cs), with no Unity install.
//
// Every type and member here has the name, namespace and signature it has in Unity 2021.3 to 6 (UnityEngine,
// UnityEditor), so code that compiles against this is very likely to compile in Unity. The behaviour is a model:
// SerializedObject walks the object's serialized fields by reflection the way Unity's inspector does (public or
// [SerializeField], depth first, nested [Serializable] classes as Generic properties), the AssetDatabase is a
// dictionary of paths, scenes hold GameObjects, and rendering writes a few bytes. Tests set the scene up through
// the members marked "test:", which Unity does not have; the bridge never calls them.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Reflection;

namespace UnityEngine
{
    public class Object
    {
        string ownName = "";
        public virtual string name { get => ownName; set => ownName = value; }
        public static implicit operator bool(Object o) => !ReferenceEquals(o, null) && !o.destroyed;
        internal bool destroyed;
        public HideFlags hideFlags { get; set; }
        public static bool operator ==(Object a, Object b) => ReferenceEquals(a, b) || (!(bool)a && !(bool)b); // a destroyed object equals null
        public static bool operator !=(Object a, Object b) => !(a == b);
        public override bool Equals(object other) => ReferenceEquals(this, other);
        public override int GetHashCode() => System.Runtime.CompilerServices.RuntimeHelpers.GetHashCode(this);
        public static void DestroyImmediate(Object obj) { if (!ReferenceEquals(obj, null)) obj.destroyed = true; }
        public override string ToString() => $"{name} ({GetType().FullName})";
    }

    public class ScriptableObject : Object
    {
        public static T CreateInstance<T>() where T : ScriptableObject, new() => new T { name = typeof(T).Name };
    }

    public class GameObject : Object
    {
        readonly List<Component> components = new List<Component>();
        public Transform transform { get; }
        public SceneManagement.Scene scene => transform.root.sceneOf;
        public GameObject(string name) { this.name = name; transform = new Transform(); Attach(transform); }
        public GameObject(string name, params Type[] components) { this.name = name; transform = components.Contains(typeof(RectTransform)) ? new RectTransform() : new Transform(); Attach(transform); }
        public bool activeSelf { get; private set; } = true;
        public void SetActive(bool value) => activeSelf = value;
        public bool activeInHierarchy => activeSelf && (transform.parent == null || transform.parent.gameObject.activeInHierarchy);
        public T GetComponentInParent<T>() where T : class => GetComponent<T>() ?? (transform.parent == null ? null : transform.parent.gameObject.GetComponentInParent<T>());
        void Attach(Component c) { c.gameObject = this; components.Add(c); }
        public T AddComponent<T>() where T : Component, new() { var c = new T(); Attach(c); return c; }
        // test: a component slot whose script is missing (Unity returns null for it)
        public void AddMissingScript() => components.Add(null);
        public T GetComponent<T>() where T : class => components.OfType<T>().FirstOrDefault();
        public T[] GetComponents<T>() where T : class => components.Select(c => c as T).Where(c => c != null || typeof(T) == typeof(Component)).ToArray();
        public T[] GetComponentsInChildren<T>(bool includeInactive) where T : class
        {
            var list = new List<T>(GetComponents<T>().Where(c => c != null));
            foreach (var child in transform.children) list.AddRange(child.gameObject.GetComponentsInChildren<T>(includeInactive));
            return list.ToArray();
        }
    }

    public class Component : Object
    {
        public GameObject gameObject { get; internal set; }
        public Transform transform => gameObject.transform;
        public override string name { get => gameObject != null ? gameObject.name : base.name; set { if (gameObject != null) gameObject.name = value; else base.name = value; } }
        public T GetComponent<T>() where T : class => gameObject.GetComponent<T>();
    }

    public class Behaviour : Component { public bool enabled { get; set; } = true; }
    public class MonoBehaviour : Behaviour { }

    [Flags] public enum HideFlags { None = 0, HideAndDontSave = 61 }

    public class RectTransform : Transform
    {
        public Vector3 min, max; // test: its corners in the world
        // bottom left, top left, top right, bottom right
        public void GetWorldCorners(Vector3[] fourCornersArray)
        {
            fourCornersArray[0] = min; fourCornersArray[1] = new Vector3(min.x, max.y, min.z); fourCornersArray[2] = max; fourCornersArray[3] = new Vector3(max.x, min.y, min.z);
        }
    }
    public struct Bounds { public Vector3 min { get; set; } public Vector3 max { get; set; } }
    public class Renderer : Component { public bool enabled { get; set; } = true; public Bounds bounds { get; set; } }

    public class Transform : Component, IEnumerable
    {
        internal readonly List<Transform> children = new List<Transform>();
        Transform parentT;
        internal SceneManagement.Scene sceneOf;
        public Transform parent
        {
            get => parentT;
            set { parentT?.children.Remove(this); parentT = value; value?.children.Add(this); }
        }
        public Transform root => parentT == null ? this : parentT.root;
        public int childCount => children.Count;
        public Transform GetChild(int i) => children[i];
        public Transform Find(string path)
        {
            var t = this;
            foreach (var part in path.Split('/'))
            {
                t = t.children.FirstOrDefault(c => c.gameObject.name == part);
                if (t == null) return null;
            }
            return t;
        }
        public IEnumerator GetEnumerator() => children.GetEnumerator();
    }

    public struct Rect { public float x, y, width, height; public Rect(float x, float y, float width, float height) { this.x = x; this.y = y; this.width = width; this.height = height; } }

    public struct Color
    {
        public float r, g, b, a;
        public Color(float r, float g, float b, float a) { this.r = r; this.g = g; this.b = b; this.a = a; }
        public Color(float r, float g, float b) : this(r, g, b, 1f) { }
        public static Color white => new Color(1, 1, 1, 1);
        public static Color black => new Color(0, 0, 0, 1);
        public override string ToString() => string.Format(CultureInfo.InvariantCulture, "RGBA({0:F3}, {1:F3}, {2:F3}, {3:F3})", r, g, b, a);
    }

    public struct Vector2 { public float x, y; public Vector2(float x, float y) { this.x = x; this.y = y; } }
    public struct Vector3 { public float x, y, z; public Vector3(float x, float y, float z) { this.x = x; this.y = y; this.z = z; } }

    public static class ColorUtility
    {
        static readonly Dictionary<string, string> Named = new Dictionary<string, string>
        {
            ["red"] = "ff0000", ["cyan"] = "00ffff", ["blue"] = "0000ff", ["darkblue"] = "0000a0", ["lightblue"] = "add8e6", ["purple"] = "800080",
            ["yellow"] = "ffff00", ["lime"] = "00ff00", ["fuchsia"] = "ff00ff", ["white"] = "ffffff", ["silver"] = "c0c0c0", ["grey"] = "808080",
            ["black"] = "000000", ["orange"] = "ffa500", ["brown"] = "a52a2a", ["maroon"] = "800000", ["green"] = "008000", ["olive"] = "808000",
            ["navy"] = "000080", ["teal"] = "008080", ["aqua"] = "00ffff", ["magenta"] = "ff00ff",
        };
        // Unity reads #RGB, #RRGGBB, #RGBA, #RRGGBBAA and a few color names.
        public static bool TryParseHtmlString(string htmlString, out Color color)
        {
            color = new Color(0, 0, 0, 1);
            if (string.IsNullOrEmpty(htmlString)) return false;
            var s = htmlString;
            if (s[0] != '#') { if (!Named.TryGetValue(s.ToLowerInvariant(), out s)) return false; }
            else s = s.Substring(1);
            if (s.Length == 3 || s.Length == 4) s = string.Concat(s.Select(ch => new string(ch, 2)));
            if (s.Length != 6 && s.Length != 8) return false;
            if (!s.All(Uri.IsHexDigit)) return false;
            byte B(int i) => byte.Parse(s.Substring(i, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture);
            color = new Color(B(0) / 255f, B(2) / 255f, B(4) / 255f, s.Length == 8 ? B(6) / 255f : 1f);
            return true;
        }
        static string X(float v) => ((int)Math.Round(Math.Max(0, Math.Min(1, v)) * 255)).ToString("X2", CultureInfo.InvariantCulture);
        public static string ToHtmlStringRGB(Color color) => X(color.r) + X(color.g) + X(color.b);
        public static string ToHtmlStringRGBA(Color color) => ToHtmlStringRGB(color) + X(color.a);
    }

    public static class Mathf
    {
        public static float Min(float a, float b) => a < b ? a : b;
        public static int Min(int a, int b) => a < b ? a : b;
        public static float Max(float a, float b) => a > b ? a : b;
        public static int Max(int a, int b) => a > b ? a : b;
        public static float Abs(float f) => Math.Abs(f);
        public static int Abs(int value) => Math.Abs(value);
        public static float Round(float f) => (float)Math.Round(f);
        public static float Clamp(float value, float min, float max) => value < min ? min : value > max ? max : value;
        public static float Clamp01(float value) => Clamp(value, 0, 1);
        public static int Clamp(int value, int min, int max) => value < min ? min : value > max ? max : value;
    }

    public static class Debug
    {
        public static readonly List<string> Logged = new List<string>(); // test: everything logged, with its level
        public static void Log(object message) => Logged.Add("log: " + message);
        public static void LogWarning(object message) => Logged.Add("warning: " + message);
        public static void LogError(object message) => Logged.Add("error: " + message);
    }

    public static class Application
    {
        public static string unityVersion => "6000.0.0f1 (stand-in)";
        public static string dataPath { get; set; } = "/tmp/project/Assets"; // test: set by the test (Unity's is read-only)
        public static string productName => "Test game";
        public static string opened; // test
        public static void OpenURL(string url) => opened = url;
        public static bool isBatchMode { get; set; }                          // test: set by the test (Unity's is read-only)
    }

    [AttributeUsage(AttributeTargets.Field, Inherited = true, AllowMultiple = false)]
    public sealed class RangeAttribute : PropertyAttribute
    {
        public readonly float min;
        public readonly float max;
        public RangeAttribute(float min, float max) { this.min = min; this.max = max; }
    }
    public abstract class PropertyAttribute : Attribute { }
    [AttributeUsage(AttributeTargets.Field)] public sealed class SerializeField : Attribute { }
    [AttributeUsage(AttributeTargets.Field)] public sealed class HideInInspector : Attribute { }

    public enum RenderMode { ScreenSpaceOverlay = 0, ScreenSpaceCamera = 1, WorldSpace = 2 }
    public enum TextureFormat { Alpha8 = 1, RGB24 = 3, RGBA32 = 4 }

    public class Camera : Behaviour
    {
        public static Camera main { get; set; } // test: set by the test
        public RenderTexture targetTexture { get; set; }
        public float nearClipPlane { get; set; } = 0.3f;
        public int pixelWidth { get; set; } = 640;
        public int pixelHeight { get; set; } = 360;
        // test: a camera at the origin that looks along z and sees x and y from -1 to 1
        public Vector3 WorldToViewportPoint(Vector3 position) => new Vector3((position.x + 1) / 2, (position.y + 1) / 2, position.z);
        public int renders; // test: how many times it rendered
        public Func<string> onRender; // test: what the picture shows, read from the scene when it renders
        public string lastPicture;
        public void Render() { renders++; lastPicture = onRender?.Invoke() ?? ""; if (targetTexture != null) targetTexture.picture = lastPicture; }
    }

    public class Canvas : Behaviour
    {
        public RenderMode renderMode { get; set; }
        public Camera worldCamera { get; set; }
        public float planeDistance { get; set; } = 100f;
        public bool isRootCanvas => transform.parent == null || transform.parent.gameObject.GetComponent<Canvas>() == null;
        public Canvas rootCanvas => isRootCanvas ? this : transform.parent.gameObject.GetComponentInParent<Canvas>().rootCanvas;
        public static int forced; // test
        public static void ForceUpdateCanvases() => forced++;
    }

    public class Texture : Object { public int width { get; protected internal set; } public int height { get; protected internal set; } }
    public class RenderTexture : Texture
    {
        public static RenderTexture active { get; set; }
        internal string picture = "";
        public RenderTexture(int width, int height, int depth) { }
    }
    public class Texture2D : Texture
    {
        public string picture = "";
        public Texture2D(int width, int height, TextureFormat textureFormat, bool mipChain) { this.width = width; this.height = height; }
        public void SetPixel(int x, int y, Color color) { }
        public void ReadPixels(Rect source, int destX, int destY) => picture = RenderTexture.active?.picture ?? "";
        public void Apply() { }
    }
    public static class ImageConversion
    {
        // test: reads the size out of a real PNG, and takes the ones EncodeToPNG below makes as 640 x 360
        public static bool LoadImage(this Texture2D tex, byte[] data)
        {
            if (data.Length < 8 || data[0] != 0x89) return false;
            var real = data.Length > 24 && data[12] == 'I' && data[13] == 'H';
            tex.width = real ? data[18] * 256 + data[19] : 640; tex.height = real ? data[22] * 256 + data[23] : 360;
            return true;
        }
        // test: a PNG signature and then what the camera saw, so a test can tell the pictures apart
        public static byte[] EncodeToPNG(this Texture2D tex) => new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }.Concat(System.Text.Encoding.UTF8.GetBytes(tex.picture)).ToArray();
    }

    public static class Resources
    {
        public static readonly List<Object> Loaded = new List<Object>(); // test: every object in memory
        public static T[] FindObjectsOfTypeAll<T>() where T : Object => Loaded.OfType<T>().ToArray();
    }
}

namespace UnityEngine.SceneManagement
{
    public struct Scene
    {
        internal SceneData data;
        public string path => data?.path ?? "";
        public string name => data?.name ?? "";
        public bool isLoaded => data != null;
        public bool isDirty => data?.dirty ?? false;
        public bool IsValid() => data != null;
        public GameObject[] GetRootGameObjects() => data?.roots.ToArray() ?? new GameObject[0];
    }
    public class SceneData { public string path, name; public bool dirty; public List<GameObject> roots = new List<GameObject>(); }

    public static class SceneManager
    {
        public static readonly List<SceneData> Open = new List<SceneData>(); // test: the open scenes
        public static int sceneCount => Open.Count;
        public static Scene GetSceneAt(int index) => new Scene { data = Open[index] };
        public static Scene GetActiveScene() => Open.Count > 0 ? new Scene { data = Open[0] } : default;
        // test: a scene with these root objects
        public static Scene AddScene(string path, params GameObject[] roots)
        {
            var d = new SceneData { path = path, name = System.IO.Path.GetFileNameWithoutExtension(path) };
            Open.Add(d);
            var s = new Scene { data = d };
            foreach (var r in roots) { d.roots.Add(r); r.transform.sceneOf = s; }
            return s;
        }
    }
}

namespace UnityEditor
{
    using UnityEngine;

    [AttributeUsage(AttributeTargets.Class)] public sealed class InitializeOnLoadAttribute : Attribute { }
    [AttributeUsage(AttributeTargets.Method, AllowMultiple = true)]
    public sealed class MenuItem : Attribute
    {
        public string menuItem; public bool validate; public int priority;
        public MenuItem(string itemName) : this(itemName, false) { }
        public MenuItem(string itemName, bool isValidateFunction) { menuItem = itemName; validate = isValidateFunction; }
        public MenuItem(string itemName, bool isValidateFunction, int priority) : this(itemName, isValidateFunction) { this.priority = priority; }
    }

    public static class Menu { public static readonly Dictionary<string, bool> Checked = new Dictionary<string, bool>(); public static void SetChecked(string menuPath, bool isChecked) => Checked[menuPath] = isChecked; }

    public static class EditorApplication
    {
        public delegate void CallbackFunction();
        public static CallbackFunction update;
        public static double timeSinceStartup { get; set; } // test: set by the test
        public static bool isCompiling => false;
        public static bool isUpdating => false;
        public static bool isPlayingOrWillChangePlaymode => false;
        public static bool isPlaying { get; set; }
        public static int? exitCode; // test
        public static void Exit(int returnValue) => exitCode = returnValue;
    }

    public static class EditorGUIUtility
    {
        public static string systemCopyBuffer { get; set; } = "";
        public static Object pinged; // test
        public static void PingObject(Object obj) => pinged = obj;
    }

    public static class EditorPrefs
    {
        static readonly Dictionary<string, bool> bools = new Dictionary<string, bool>();
        public static bool GetBool(string key, bool defaultValue) => bools.TryGetValue(key, out var v) ? v : defaultValue;
        public static bool GetBool(string key) => GetBool(key, false);
        public static void SetBool(string key, bool value) => bools[key] = value;
    }

    public static class Selection { public static Object activeObject { get; set; } }

    public static class EditorUtility
    {
        public static Func<string, string, bool> answer = (title, message) => true; // test: what the developer presses
        public static readonly List<string> Asked = new List<string>();
        public static readonly HashSet<Object> Dirty = new HashSet<Object>();
        public static string file = ""; // test: what they choose
        public static string OpenFilePanel(string title, string directory, string extension) => file;
        public static string revealed; // test
        public static void RevealInFinder(string path) => revealed = path;
        public static void FocusProjectWindow() { }
        public static bool DisplayDialog(string title, string message, string ok, string cancel) { Asked.Add(message); return answer(title, message); }
        public static bool IsPersistent(Object target) => AssetDatabase.Assets.ContainsValue(target);
        public static void SetDirty(Object target) => Dirty.Add(target);
    }

    public static class AssetDatabase
    {
        public static readonly Dictionary<string, Object> Assets = new Dictionary<string, Object>(); // test: path -> asset
        public static int saves;
        public static Object LoadMainAssetAtPath(string assetPath) => assetPath != null && Assets.TryGetValue(assetPath, out var o) ? o : null;
        public static string GetAssetPath(Object assetObject)
        {
            foreach (var kv in Assets)
            {
                if (ReferenceEquals(kv.Value, assetObject)) return kv.Key;
                if (kv.Value is GameObject prefab && assetObject is Component c && ReferenceEquals(c.transform.root.gameObject, prefab)) return kv.Key;
            }
            return "";
        }
        public static void SaveAssets() => saves++;
        public static string openedAt; // test
        public static bool OpenAsset(Object target, int lineNumber) { openedAt = $"{GetAssetPath(target)}:{lineNumber}"; return true; }
        public static void Refresh() { }
    }

    public static class Undo
    {
        public static readonly List<string> Groups = new List<string>(); // test
        static int group;
        public static void IncrementCurrentGroup() => group++;
        public static int GetCurrentGroup() => group;
        public static void SetCurrentGroupName(string name) => Groups.Add(name);
        public static void CollapseUndoOperations(int groupIndex) { }
    }

    public static class ObjectNames
    {
        // "m_SlotSize" -> "Slot Size", "slotSize" -> "Slot Size", "_hp" -> "Hp", "kMax" -> "Max", "UIScale" -> "UI Scale"
        public static string NicifyVariableName(string name)
        {
            if (string.IsNullOrEmpty(name)) return name;
            var s = name;
            if (s.StartsWith("m_")) s = s.Substring(2);
            else if (s.Length > 1 && s[0] == 'k' && char.IsUpper(s[1])) s = s.Substring(1);
            s = s.TrimStart('_');
            var sb = new System.Text.StringBuilder();
            for (var i = 0; i < s.Length; i++)
            {
                var ch = s[i];
                if (i > 0 && char.IsUpper(ch) && (char.IsLower(s[i - 1]) || (i + 1 < s.Length && char.IsLower(s[i + 1]) && char.IsUpper(s[i - 1])))) sb.Append(' ');
                else if (i > 0 && char.IsDigit(ch) && !char.IsDigit(s[i - 1])) sb.Append(' ');
                sb.Append(i == 0 ? char.ToUpperInvariant(ch) : ch);
            }
            return sb.ToString();
        }
    }

    public enum SerializedPropertyType
    {
        Generic = -1, Integer = 0, Boolean = 1, Float = 2, String = 3, Color = 4, ObjectReference = 5, LayerMask = 6, Enum = 7,
        Vector2 = 8, Vector3 = 9, Vector4 = 10, Rect = 11, ArraySize = 12, Character = 13, AnimationCurve = 14, Bounds = 15,
        Gradient = 16, Quaternion = 17, ExposedReference = 18, FixedBufferSize = 19, Vector2Int = 20, Vector3Int = 21,
        RectInt = 22, BoundsInt = 23, ManagedReference = 24, Hash128 = 25,
    }

    public class SerializedObject : IDisposable
    {
        internal readonly Object target;
        internal readonly List<SerializedProperty.Node> nodes = new List<SerializedProperty.Node>();
        public Object targetObject => target;
        public SerializedObject(Object obj)
        {
            target = obj ?? throw new ArgumentNullException(nameof(obj));
            if (obj is MonoBehaviour || obj is ScriptableObject) nodes.Add(new SerializedProperty.Node { path = "m_Script", name = "m_Script", depth = 0, type = SerializedPropertyType.ObjectReference });
            Walk(obj.GetType(), "", 0, new List<FieldInfo>());
        }
        static bool Serialized(FieldInfo f) =>
            !f.IsStatic && !f.IsInitOnly && !f.IsNotSerialized && (f.IsPublic || f.GetCustomAttribute<SerializeField>() != null);
        static IEnumerable<FieldInfo> Fields(Type t)
        {
            var chain = new List<Type>();
            for (var x = t; x != null && x != typeof(Object) && x != typeof(object) && x.Assembly == t.Assembly; x = x.BaseType) chain.Insert(0, x);
            return chain.SelectMany(x => x.GetFields(BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.DeclaredOnly)).Where(Serialized);
        }
        void Walk(Type t, string prefix, int depth, List<FieldInfo> chain)
        {
            foreach (var f in Fields(t))
            {
                var path = prefix + f.Name;
                var c = new List<FieldInfo>(chain) { f };
                var ft = f.FieldType;
                var type = TypeOf(ft);
                var node = new SerializedProperty.Node { path = path, name = f.Name, depth = depth, type = type, chain = c, visible = f.GetCustomAttribute<HideInInspector>() == null };
                node.isArray = ft == typeof(string) || ft.IsArray || (ft.IsGenericType && ft.GetGenericTypeDefinition() == typeof(List<>));
                nodes.Add(node);
                if (type == SerializedPropertyType.Generic && !node.isArray) Walk(ft, path + ".", depth + 1, c);
            }
        }
        static SerializedPropertyType TypeOf(Type t)
        {
            if (t == typeof(float) || t == typeof(double)) return SerializedPropertyType.Float;
            if (t == typeof(int) || t == typeof(long) || t == typeof(short) || t == typeof(byte) || t == typeof(uint)) return SerializedPropertyType.Integer;
            if (t == typeof(bool)) return SerializedPropertyType.Boolean;
            if (t == typeof(string)) return SerializedPropertyType.String;
            if (t == typeof(Color)) return SerializedPropertyType.Color;
            if (t.IsEnum) return SerializedPropertyType.Enum;
            if (t == typeof(Vector2)) return SerializedPropertyType.Vector2;
            if (t == typeof(Vector3)) return SerializedPropertyType.Vector3;
            if (typeof(Object).IsAssignableFrom(t)) return SerializedPropertyType.ObjectReference;
            return SerializedPropertyType.Generic;
        }
        public SerializedProperty GetIterator() => new SerializedProperty(this, -1);
        public SerializedProperty FindProperty(string propertyPath)
        {
            var i = nodes.FindIndex(n => n.path == propertyPath);
            return i < 0 ? null : new SerializedProperty(this, i);
        }
        public int applied, appliedWithoutUndo; // test
        internal readonly Dictionary<string, (SerializedProperty property, object value)> pending = new Dictionary<string, (SerializedProperty, object)>(); // set, but not in the object yet
        void Flush() { foreach (var p in pending.Values) p.property.Write(p.value); pending.Clear(); }
        public bool ApplyModifiedProperties() { applied++; Flush(); return true; }
        public bool ApplyModifiedPropertiesWithoutUndo() { appliedWithoutUndo++; Flush(); return true; }
        public void Dispose() { }
    }

    public class SerializedProperty : IDisposable
    {
        internal class Node { public string path, name; public int depth; public SerializedPropertyType type; public bool isArray, visible = true; public List<FieldInfo> chain = new List<FieldInfo>(); }
        readonly SerializedObject so;
        int index;
        internal SerializedProperty(SerializedObject so, int index) { this.so = so; this.index = index; }
        Node N => so.nodes[index];
        public SerializedObject serializedObject => so;
        public string propertyPath => N.path;
        public string name => N.name;
        public int depth => N.depth;
        public SerializedPropertyType propertyType => N.type;
        public bool isArray => N.isArray;
        public SerializedProperty Copy() => new SerializedProperty(so, index);
        public bool Next(bool enterChildren) => Step(enterChildren, false);
        public bool NextVisible(bool enterChildren) => Step(enterChildren, true);
        bool Step(bool enter, bool visibleOnly)
        {
            var i = index;
            var d = i >= 0 ? so.nodes[i].depth : -1;
            while (true)
            {
                i++;
                if (i >= so.nodes.Count) return false;
                var n = so.nodes[i];
                if (index >= 0 && !enter && n.depth > d) continue; // skip the children of the current property
                if (visibleOnly && (!n.visible || so.nodes.Take(i).Any(p => !p.visible && n.path.StartsWith(p.path + ".")))) { if (!enter) d = Math.Min(d, n.depth); continue; }
                index = i;
                return true;
            }
        }

        object Get()
        {
            if (so.pending.TryGetValue(N.path, out var set)) return set.value;
            object o = so.target;
            foreach (var f in N.chain) o = f.GetValue(o);
            return o;
        }
        void Set(object value) => so.pending[N.path] = (Copy(), value);
        internal void Write(object value)
        {
            // walk down, then set back up: nested structs are copies
            var objs = new List<object> { so.target };
            for (var i = 0; i < N.chain.Count - 1; i++) objs.Add(N.chain[i].GetValue(objs[i]));
            object v = value;
            for (var i = N.chain.Count - 1; i >= 0; i--) { N.chain[i].SetValue(objs[i], v); v = objs[i]; }
        }
        T As<T>(SerializedPropertyType want) { if (N.type != want) throw new InvalidOperationException($"{N.path} is a {N.type}, not a {want}"); return (T)Convert.ChangeType(Get(), typeof(T), CultureInfo.InvariantCulture); }
        public float floatValue { get => As<float>(SerializedPropertyType.Float); set => Set(Convert.ChangeType(value, N.chain.Last().FieldType, CultureInfo.InvariantCulture)); }
        public double doubleValue { get => As<double>(SerializedPropertyType.Float); set => Set(Convert.ChangeType(value, N.chain.Last().FieldType, CultureInfo.InvariantCulture)); }
        public int intValue { get => As<int>(SerializedPropertyType.Integer); set => Set(Convert.ChangeType(value, N.chain.Last().FieldType, CultureInfo.InvariantCulture)); }
        public bool boolValue { get => As<bool>(SerializedPropertyType.Boolean); set => Set(value); }
        public string stringValue { get => (string)Get(); set => Set(value); }
        public Color colorValue { get => (Color)Get(); set => Set(value); }
        public string[] enumNames => N.type == SerializedPropertyType.Enum ? Enum.GetNames(N.chain.Last().FieldType) : new string[0];
        public string[] enumDisplayNames => enumNames.Select(ObjectNames.NicifyVariableName).ToArray();
        public int enumValueIndex
        {
            get => Array.IndexOf(Enum.GetValues(N.chain.Last().FieldType).Cast<object>().ToArray(), Get());
            set => Set(Enum.GetValues(N.chain.Last().FieldType).GetValue(value));
        }
        public void Dispose() { }
    }
}

namespace UnityEditor.SceneManagement
{
    using UnityEngine.SceneManagement;
    public enum OpenSceneMode { Single = 0, Additive = 1, AdditiveWithoutLoading = 2 }
    public static class EditorSceneManager
    {
        public static readonly Dictionary<string, Func<Scene>> Saved = new Dictionary<string, Func<Scene>>(); // test: scenes on disk
        public static bool MarkSceneDirty(Scene scene) { if (scene.data != null) scene.data.dirty = true; return scene.data != null; }
        public static bool saveAnswer = true; // test: false when they press Cancel
        public static bool SaveCurrentModifiedScenesIfUserWantsTo() => saveAnswer;
        public static Scene OpenScene(string scenePath, OpenSceneMode mode)
        {
            if (mode == OpenSceneMode.Single) SceneManager.Open.Clear();
            return Saved.TryGetValue(scenePath, out var make) ? make() : SceneManager.AddScene(scenePath);
        }
    }
}
