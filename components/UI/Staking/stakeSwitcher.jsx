"use client"
import sauceUp from "../../../assets/stakeSauceUp.png"
import sauceDown from "../../../assets/stakeSauceDown.png"

//Stake Buttons
const babyTacoButtonUp = "/art/projectImages/staking/BABIES-Button.png"
const babyTacoButtonDown = "/art/projectImages/staking/BABIES-Button-DOWN.png"
const doodledButtonUp = "/art/buttons/doodledUP.png"
const doodledButtonDown = "/art/buttons/doodledDOWN.png"
const guacoUP = "/art/projectImages/staking/Guaco-UP.png"
const guacoDown = "/art/projectImages/staking/Guaco-DOWN.png"
const GVSCUP = "/art/buttons/guacvscreamUP.png"
const GVSCDown = "/art/buttons/guacvscreamDOWN.png"
const pixelDoodledButton = "/art/buttons/pixelDoodUP.png"
const pixelDoodledButtonDown = "/art/buttons/pixelDoodDOWN.png"
const pixelTacoButtonUp = "/art/buttons/pixelTacoUP.png"
const pixelTacoButtonDown = "/art/buttons/pixelTacoDOWN.png"
const tacoTribeButtonUp = "/art/buttons/Taco-Tribe-UP.png"
const tacoTribeButtonDown = "/art/buttons/Taco-Tribe-DOWN.png"

//StakingButtonTemplate
import StakingButton from '../Buttons/stakingButton'

export default function StakeSwitcher({ changeButton, button }) {


    return (
        <>
            {/* <div className=' left-0 z-10 w-screen flex flex-row xl:gap-10 lg:gap-5 fixed justify-center xl:my-0 xl:mb-4 my-8'> */}
            <div className=' w-screen flex flex-row lg:gap-5 justify-center xl:my-0 xl:mb-4 my-8 max-md:flex-wrap gap-2'>
                <StakingButton upImage={tacoTribeButtonUp} downImage={tacoTribeButtonDown} selected={button === 0 ? true : false} changeButton={changeButton} type={0} />
                <StakingButton upImage={pixelTacoButtonUp} downImage={pixelTacoButtonDown} selected={button === 3 ? true : false} changeButton={changeButton} type={3} />
                <StakingButton upImage={doodledButtonUp} downImage={doodledButtonDown} selected={button === 1 ? true : false} changeButton={changeButton} type={1} />
                <StakingButton upImage={pixelDoodledButton} downImage={pixelDoodledButtonDown} selected={button === 4 ? true : false} changeButton={changeButton} type={4} />
                <StakingButton upImage={babyTacoButtonUp} downImage={babyTacoButtonDown} selected={button === 5 ? true : false} changeButton={changeButton} type={5} />
                <StakingButton upImage={guacoUP} downImage={guacoDown} selected={button === 6 ? true : false} changeButton={changeButton} type={6} />
                <StakingButton upImage={GVSCUP} downImage={GVSCDown} selected={button === 7 ? true : false} changeButton={changeButton} type={7} />
                <StakingButton upImage={sauceUp} downImage={sauceDown} selected={button === 8 ? true : false} changeButton={changeButton} type={8} />
            </div>
        </>
    )
}