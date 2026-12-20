import sauceUp from "../../../assets/stakeSauceUp.png"
import sauceDown from "../../../assets/stakeSauceDown.png"
import styles from "./stakingButton.module.css"

const heads = {
  0: "/art/projectImages/staking/StakingDappArt.png",
  1: "/art/projectImages/staking/doodle.png",
  3: "/art/collections/3.svg",
  4: "/art/collections/4.svg",
  5: "/art/projectImages/staking/babies.png",
  6: "/art/projectImages/staking/guacos.png",
  7: "/art/collections/7.svg",
}

export default function StakingButton({ type, name, selected, changeButton }) {
  return (
    <button type="button" aria-pressed={selected} onClick={() => !selected && changeButton(type)}
      className={styles.button}>
      <span className={styles.frame}>
        {type === 8 ? (
          <>
            <img alt="" src={sauceUp.src} className={styles.up} />
            <img alt="" src={sauceDown.src} className={styles.down} />
          </>
        ) : (
          <span className={styles.face}>
            <img alt="" src={heads[type]} data-type={type} />
          </span>
        )}
      </span>
      {name}
    </button>
  )
}
