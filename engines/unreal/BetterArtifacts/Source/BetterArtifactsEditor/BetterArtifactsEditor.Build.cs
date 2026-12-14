// Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.

using UnrealBuildTool;

public class BetterArtifactsEditor : ModuleRules
{
	public BetterArtifactsEditor(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;

		PublicDependencyModuleNames.AddRange(new string[] { "Core" });

		PrivateDependencyModuleNames.AddRange(new string[]
		{
			"CoreUObject",
			"Engine",
			"Slate",
			"SlateCore",
			"ToolMenus",
			"ApplicationCore",
			"DesktopPlatform",
			"PythonScriptPlugin"
		});
	}
}
