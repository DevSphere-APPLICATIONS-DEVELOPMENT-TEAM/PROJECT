import { useRouter } from "expo-router";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
} from "react-native";

type Tab = {
  key: string; 
  label: string;
  icon: SymbolViewProps["name"];
  route?: string; 
};

const TABS: Tab[] = [
  { key: "home", label: "Home", icon: { ios: "house.fill", android: "home", web: "home" }, route: "/dashboard" },
  { key: "activity", label: "Activity", icon: { ios: "clock.fill", android: "schedule", web: "schedule" }, route: "/activity" },
  { key: "publish", label: "Publish", icon: { ios: "plus.circle.fill", android: "add_circle", web: "add_circle" }, route: "/publish-ride" },
  { key: "messages", label: "Messages", icon: { ios: "bubble.left.fill", android: "chat_bubble", web: "chat_bubble" }, route: "/messages" },
  { key: "profile", label: "Profile", icon: { ios: "person.fill", android: "person", web: "person" }, route: "/profile" },
];

export default function NavBar({ active }: { active: string }) {
  const router = useRouter();

  return (
    <View style={styles.bottomNav}>
      {TABS.map((tab) => {
        const isActive = tab.key === active;

        return (
          <TouchableOpacity
            key={tab.key}
            style={styles.navItem}
            onPress={() => {
              if (tab.route) {
                if (!isActive) router.push(tab.route as any);
              }
            }}
          >
            <View style={styles.navIconBox}>
              <SymbolView
                name={tab.icon}
                size={22}
                tintColor={isActive ? "#F28A24" : "#888888"}
                weight="medium"
                style={styles.navIcon}
              />
            </View>
            <Text style={isActive ? styles.navTextActive : styles.navText}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bottomNav: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 100,
    elevation: 12,
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    paddingVertical: 12,
    paddingBottom: 20,
    borderTopWidth: 1,
    borderTopColor: "#EEEEEE",
  },

  navItem: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    flex: 1,
    minWidth: 0,
  },

  navIconBox: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },

  navIcon: {
    width: 22,
    height: 22,
  },

  navText: {
    fontSize: 13,
    color: "#888",
    marginTop: 3,
  },

  navTextActive: {
    fontSize: 13,
    color: "#F28A24",
    fontWeight: "bold",
    marginTop: 3,
  },
});
